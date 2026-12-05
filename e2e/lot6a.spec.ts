import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { requireIsolatedE2e } from "./require-isolated-e2e";

test.beforeAll(async ({ request }) => requireIsolatedE2e(request));
const credentials = JSON.parse(
  readFileSync(
    process.env.E2E_CREDENTIALS_FILE ??
      "/tmp/voix-alumni-lot1-credentials.json",
    "utf8",
  ),
) as Record<"RESPONSABLE" | "PRODUCTION", { email: string; password: string }>;

async function login(page: Page, role: "RESPONSABLE" | "PRODUCTION") {
  await page.goto("/");
  await page.getByLabel("Adresse e-mail").fill(credentials[role].email);
  await page.getByLabel("Mot de passe").fill(credentials[role].password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
}

test("Lot 6A : tableaux de bord et aperçu historique synthétique", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  await login(page, "RESPONSABLE");
  const personRecord = await (
    await page.request.post("/api/v1/alumni", {
      data: {
        full_name: `Alumni Tableau ${randomUUID().slice(0, 8)}`,
        job_title: "Fonction fictive",
        company: "Organisation fictive",
      },
    })
  ).json();
  const episode = await (
    await page.request.post("/api/v1/episodes", {
      data: { alumni_id: personRecord.id },
    })
  ).json();
  const confirmed = await (
    await page.request.post(`/api/v1/episodes/${episode.id}/confirm`, {
      data: {
        expected_version: episode.version,
        start_at_local: "2026-11-10T18:00",
        event_timezone: "Europe/Paris",
      },
    })
  ).json();
  expect(confirmed.id).toBe(episode.id);
  const handoff = await page.request.post(
    `/api/v1/episodes/${episode.id}/handoff`,
    { data: { expected_version: confirmed.version } },
  );
  expect(handoff.ok()).toBe(true);
  await page.reload();
  await expect(page.getByText(personRecord.full_name).first()).toBeVisible();
  const initializedTasks = await page.request.get("/api/v1/dashboard/worklist");
  expect(initializedTasks.ok()).toBe(true);
  expect(
    (await initializedTasks.json()).tasks.some(
      (item: { episode_id: string }) => item.episode_id === episode.id,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("heading", { name: /À décider|Bonjour/ }).first(),
  ).toBeVisible();
  await page.screenshot({
    path: `Docs/recette/lot-6a/dashboard-responsable-${testInfo.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/historique/importer");
  await expect(
    page.getByRole("heading", { name: "Prévisualiser un fichier CSV" }),
  ).toBeVisible();
  const person = `Fiction ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Fichier CSV").setInputFiles({
    name: `fictif-${randomUUID()}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Nom;Promotion;Date;Statut\n${person};2018;25/10/2026;Réalisé`,
    ),
  });
  await page
    .getByRole("button", { name: "Prévisualiser sans enregistrer" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Rapport de rapprochement" }),
  ).toBeVisible();
  await expect(page.getByText(person)).toBeVisible();
  await page.screenshot({
    path: `Docs/recette/lot-6a/import-preview-${testInfo.project.name}.png`,
    fullPage: true,
  });
  const productionContext = await browser.newContext({
    viewport: page.viewportSize() ?? { width: 1440, height: 900 },
    isMobile: testInfo.project.name === "mobile",
  });
  const production = await productionContext.newPage();
  await login(production, "PRODUCTION");
  await expect(
    production.getByRole("heading", { name: /À préparer|Bonjour/ }).first(),
  ).toBeVisible();
  await production.screenshot({
    path: `Docs/recette/lot-6a/dashboard-production-${testInfo.project.name}.png`,
    fullPage: true,
  });
  const protectedPreview = await production.request.post(
    "/api/v1/history-imports/preview",
    {
      data: {
        source_name: "test.csv",
        csv: "Nom\nFictif",
        mapping: { full_name: "Nom" },
      },
    },
  );
  expect(protectedPreview.status()).toBe(403);
  await productionContext.close();
});
