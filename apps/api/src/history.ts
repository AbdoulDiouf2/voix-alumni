import { createHash, randomUUID } from "node:crypto";
import type { Context, Hono } from "hono";
import type { createDatabase } from "@voix-alumni/db";
import type { BusinessEnv } from "./lot2.js";

type Database = ReturnType<typeof createDatabase>;
type MappingKey =
  | "full_name"
  | "promotion_year"
  | "job_title"
  | "company"
  | "number"
  | "title"
  | "date"
  | "time"
  | "timezone"
  | "reported_status";
const keys: MappingKey[] = [
  "full_name",
  "promotion_year",
  "job_title",
  "company",
  "number",
  "title",
  "date",
  "time",
  "timezone",
  "reported_status",
];
type Mapping = Partial<Record<MappingKey, string>>;
type Input = {
  source_name?: unknown;
  csv?: unknown;
  mapping?: unknown;
  preview_hash?: unknown;
  confirmed?: unknown;
  matches?: unknown;
};
type Mapped = Record<MappingKey, string>;
type Row = {
  source_row: number;
  source_hash: string;
  mapped: Mapped;
  date: string | null;
  number: number | null;
  reported_status: "reported_realized" | "reported_planned" | "unknown";
  errors: string[];
  warnings: string[];
  candidates: {
    id: string;
    full_name: string;
    promotion_year: string | null;
  }[];
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
const keyFor = (name: string, promotion: string) =>
  normalize(name) + "|" + normalize(promotion);
const validZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("fr", { timeZone: zone });
    return zone.includes("/");
  } catch {
    return false;
  }
};
const dateOnly = (value: string): string | null => {
  if (!value) return null;
  let y: number, m: number, d: number;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    [y, m, d] = value.split("-").map(Number);
  else if (/^\d{2}\/\d{2}\/\d{4}$/.test(value))
    [d, m, y] = value.split("/").map(Number);
  else return null;
  const candidate = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(candidate.getTime())) return null;
  const iso = candidate.toISOString().slice(0, 10);
  return iso ===
    `${y.toString().padStart(4, "0")}-${m.toString().padStart(2, "0")}-${d.toString().padStart(2, "0")}`
    ? iso
    : null;
};
function parseCsv(csv: string): string[][] {
  const delimiter =
    (csv.split(/\r?\n/, 1)[0].match(/;/g)?.length ?? 0) >
    (csv.split(/\r?\n/, 1)[0].match(/,/g)?.length ?? 0)
      ? ";"
      : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  const source = csv.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        value += '"';
        i++;
      } else if (!quoted && !value) quoted = true;
      else if (quoted) quoted = false;
      else throw new Error("CSV_QUOTE");
    } else if (char === delimiter && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(value);
      value = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else value += char;
  }
  if (quoted) throw new Error("CSV_QUOTE");
  row.push(value);
  if (row.some((x) => x.trim())) rows.push(row);
  if (!rows.length || rows.length > 501 || rows.some((r) => r.length > 40))
    throw new Error("CSV_SIZE_OR_ROWS");
  return rows;
}
function mappingFrom(value: unknown, headers: string[]): Mapping | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>,
    result: Mapping = {};
  for (const key of keys) {
    const candidate = data[key];
    if (candidate === undefined || candidate === "") continue;
    if (typeof candidate !== "string" || !headers.includes(candidate))
      return null;
    result[key] = candidate;
  }
  return result.full_name ? result : null;
}
function reported(value: string): Row["reported_status"] {
  const clean = normalize(value);
  if (["realise", "termine", "effectue"].includes(clean))
    return "reported_realized";
  if (["planifie", "a venir", "prochain", "programme"].includes(clean))
    return "reported_planned";
  return "unknown";
}
async function preview(database: Database, input: Input) {
  if (
    typeof input.csv !== "string" ||
    Buffer.byteLength(input.csv) > 1_000_000 ||
    !input.csv.trim()
  )
    throw new Error("CSV_SIZE");
  if (
    typeof input.source_name !== "string" ||
    !/^[\p{L}\p{N}_. -]{1,120}$/u.test(input.source_name)
  )
    throw new Error("SOURCE_NAME");
  const matrix = parseCsv(input.csv),
    headers = matrix[0].map((x) => x.trim());
  if (new Set(headers).size !== headers.length || !headers.every(Boolean))
    throw new Error("CSV_HEADERS");
  const mapping = mappingFrom(input.mapping, headers);
  if (!mapping) throw new Error("MAPPING");
  const candidates = (
    await database.pool.query<{
      id: string;
      full_name: string;
      promotion_year: string | null;
    }>(
      "SELECT id,full_name,promotion_year FROM alumni WHERE archived_at IS NULL",
    )
  ).rows;
  const existingNumbers = new Set(
    (
      await database.pool.query<{ public_number: number }>(
        "SELECT public_number FROM episodes WHERE public_number IS NOT NULL",
      )
    ).rows.map((x) => x.public_number),
  );
  const seenNumbers = new Set<number>(),
    people = new Map<string, number>();
  const rows: Row[] = matrix.slice(1).map((cells, index) => {
    const source_row = index + 2,
      values = Object.fromEntries(
        headers.map((h, i) => [h, (cells[i] ?? "").trim()]),
      );
    const mapped = Object.fromEntries(
      keys.map((k) => [k, mapping[k] ? (values[mapping[k]!] ?? "") : ""]),
    ) as Mapped;
    const errors: string[] = [],
      warnings: string[] = [];
    if (cells.length !== headers.length)
      errors.push("Nombre de colonnes incohérent");
    if (!mapped.full_name || mapped.full_name.length > 200)
      errors.push("Nom absent ou trop long");
    if (mapped.promotion_year && mapped.promotion_year.length > 30)
      errors.push("Promotion trop longue");
    if (
      mapped.job_title.length > 240 ||
      mapped.company.length > 180 ||
      mapped.title.length > 200
    )
      errors.push("Texte trop long");
    const number = mapped.number ? Number(mapped.number) : null;
    if (
      mapped.number &&
      (!Number.isInteger(number) || number! < 1 || number! > 9999)
    )
      errors.push("Numéro d'épisode invalide");
    if (number && existingNumbers.has(number))
      errors.push("Numéro déjà utilisé en base");
    if (number && seenNumbers.has(number))
      errors.push("Numéro répété dans ce fichier");
    if (number) seenNumbers.add(number);
    const date = dateOnly(mapped.date);
    if (mapped.date && !date)
      errors.push(
        "Date ambiguë ou invalide : utiliser JJ/MM/AAAA ou AAAA-MM-JJ",
      );
    if (mapped.date.includes("/"))
      warnings.push("Date interprétée au format français JJ/MM/AAAA");
    if (mapped.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(mapped.time))
      errors.push("Heure invalide : utiliser HH:mm");
    if (mapped.time && !mapped.timezone)
      warnings.push("Heure non zonée : aucun instant UTC ne sera déduit");
    if (mapped.timezone && !validZone(mapped.timezone))
      errors.push("Fuseau IANA invalide");
    if (
      mapped.reported_status &&
      reported(mapped.reported_status) === "unknown"
    )
      warnings.push("Statut source inconnu, conservé sans effet métier");
    const personKey = keyFor(mapped.full_name, mapped.promotion_year);
    const previous = people.get(personKey);
    if (previous)
      warnings.push(
        `Même personne apparente que la ligne ${previous} : rapprochement à contrôler`,
      );
    else people.set(personKey, source_row);
    const matches = candidates
      .filter(
        (x) =>
          normalize(x.full_name) === normalize(mapped.full_name) &&
          (!mapped.promotion_year ||
            !x.promotion_year ||
            normalize(x.promotion_year) === normalize(mapped.promotion_year)),
      )
      .map((x) => ({
        id: x.id,
        full_name: x.full_name,
        promotion_year: x.promotion_year,
      }));
    if (matches.length)
      warnings.push(
        `${matches.length} fiche(s) existante(s) à rapprocher explicitement`,
      );
    return {
      source_row,
      source_hash: hash(cells.join("\u001f")),
      mapped,
      date,
      number,
      reported_status: reported(mapped.reported_status),
      errors,
      warnings,
      candidates: matches,
    };
  });
  const file_hash = hash(input.csv),
    preview_hash = hash(
      JSON.stringify({ file_hash, source_name: input.source_name, mapping }),
    );
  const existing = (
    await database.pool.query(
      "SELECT id FROM historical_import_batches WHERE source_name=$1 AND file_hash=$2",
      [input.source_name, file_hash],
    )
  ).rows[0];
  return {
    headers,
    rows,
    file_hash,
    preview_hash,
    mapping,
    already_imported: Boolean(existing),
    commit_allowed:
      ["test", "e2e"].includes(process.env.APP_ENV ?? "") ||
      process.env.HISTORICAL_IMPORT_REAL_APPROVED === "true",
    summary: {
      total: rows.length,
      errors: rows.filter((r) => r.errors.length).length,
      candidate_rows: rows.filter((r) => r.candidates.length).length,
    },
  };
}
export function registerHistoryRoutes(
  app: Hono<BusinessEnv>,
  database: Database,
) {
  const deny = (c: Context<BusinessEnv>) =>
    c.json({ error: { code: "FORBIDDEN" } }, 403);
  app.post("/api/v1/history-imports/preview", async (c) => {
    if (c.get("organizer").role !== "RESPONSABLE") return deny(c);
    const input = (await c.req.json().catch(() => null)) as Input | null;
    try {
      return c.json(await preview(database, input ?? {}));
    } catch (error) {
      return c.json(
        {
          error: {
            code: error instanceof Error ? error.message : "INVALID_IMPORT",
          },
        },
        422,
      );
    }
  });
  app.get("/api/v1/history-imports", async (c) => {
    if (c.get("organizer").role !== "RESPONSABLE") return deny(c);
    const rows = await database.pool.query(
      "SELECT id,source_name,file_hash,row_count,imported_count,linked_count,created_at FROM historical_import_batches ORDER BY created_at DESC LIMIT 50",
    );
    return c.json({ items: rows.rows });
  });
  app.post("/api/v1/history-imports/commit", async (c) => {
    const actor = c.get("organizer");
    if (actor.role !== "RESPONSABLE") return deny(c);
    if (
      !["test", "e2e"].includes(process.env.APP_ENV ?? "") &&
      process.env.HISTORICAL_IMPORT_REAL_APPROVED !== "true"
    )
      return c.json({ error: { code: "REAL_IMPORT_APPROVAL_REQUIRED" } }, 409);
    const input = (await c.req.json().catch(() => null)) as Input | null;
    let result: Awaited<ReturnType<typeof preview>>;
    try {
      result = await preview(database, input ?? {});
    } catch (error) {
      return c.json(
        {
          error: {
            code: error instanceof Error ? error.message : "INVALID_IMPORT",
          },
        },
        422,
      );
    }
    if (input?.preview_hash !== result.preview_hash || input.confirmed !== true)
      return c.json(
        { error: { code: "PREVIEW_OR_CONFIRMATION_REQUIRED" } },
        409,
      );
    if (result.already_imported)
      return c.json({ status: "already_imported", imported: 0 });
    if (result.rows.some((r) => r.errors.length))
      return c.json(
        {
          error: {
            code: "ROW_ERRORS",
            rows: result.rows
              .filter((r) => r.errors.length)
              .map((r) => r.source_row),
          },
        },
        422,
      );
    const matches =
      input.matches &&
      typeof input.matches === "object" &&
      !Array.isArray(input.matches)
        ? (input.matches as Record<string, unknown>)
        : {};
    for (const row of result.rows) {
      const choice = matches[String(row.source_row)];
      if (
        row.candidates.length &&
        (typeof choice !== "string" ||
          (choice !== "new" && !row.candidates.some((x) => x.id === choice)))
      )
        return c.json(
          { error: { code: "MATCH_REQUIRED", row: row.source_row } },
          409,
        );
      if (!row.candidates.length && choice)
        return c.json(
          { error: { code: "INVALID_MATCH", row: row.source_row } },
          422,
        );
    }
    const client = await database.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        input!.source_name,
      ]);
      const old = await client.query(
        "SELECT id FROM historical_import_batches WHERE source_name=$1 AND file_hash=$2",
        [input!.source_name, result.file_hash],
      );
      if (old.rowCount) {
        await client.query("COMMIT");
        return c.json({ status: "already_imported", imported: 0 });
      }
      const batchId = randomUUID(),
        byKey = new Map<string, string>();
      let linked = 0;
      await client.query(
        "INSERT INTO historical_import_batches(id,source_name,file_hash,mapping_json,row_count,imported_count,linked_count,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          batchId,
          input!.source_name,
          result.file_hash,
          JSON.stringify(result.mapping),
          result.rows.length,
          result.rows.length,
          0,
          actor.user.id,
        ],
      );
      for (const row of result.rows) {
        const personKey = keyFor(
          row.mapped.full_name,
          row.mapped.promotion_year,
        );
        let alumniId =
          matches[String(row.source_row)] === "new"
            ? undefined
            : (matches[String(row.source_row)] as string | undefined);
        if (alumniId) {
          const check = await client.query<{
            full_name: string;
            promotion_year: string | null;
          }>(
            "SELECT full_name,promotion_year FROM alumni WHERE id=$1 AND archived_at IS NULL",
            [alumniId],
          );
          if (
            !check.rowCount ||
            normalize(check.rows[0].full_name) !==
              normalize(row.mapped.full_name) ||
            (row.mapped.promotion_year &&
              check.rows[0].promotion_year &&
              normalize(check.rows[0].promotion_year) !==
                normalize(row.mapped.promotion_year))
          )
            throw new Error("MATCH_CHANGED");
          linked++;
        } else if (matches[String(row.source_row)] !== "new")
          alumniId = byKey.get(personKey);
        if (!alumniId) {
          alumniId = randomUUID();
          await client.query(
            "INSERT INTO alumni(id,full_name,promotion_year,job_title,company,source_ref,relation_status,lead_user_id,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,'brouillon',$7,$7,$7)",
            [
              alumniId,
              row.mapped.full_name,
              row.mapped.promotion_year || null,
              row.mapped.job_title || null,
              row.mapped.company || null,
              `${input!.source_name}#${row.source_row}`,
              actor.user.id,
            ],
          );
          await client.query(
            "INSERT INTO business_events(id,entity_type,entity_id,action,actor_user_id,details) VALUES($1,'alumni',$2,'historical.alumni_imported',$3,$4)",
            [
              randomUUID(),
              alumniId,
              actor.user.id,
              JSON.stringify({ batch_id: batchId, source_row: row.source_row }),
            ],
          );
        }
        byKey.set(personKey, alumniId);
        const hasEpisode = Boolean(
          row.number ||
          row.mapped.title ||
          row.date ||
          row.mapped.time ||
          row.mapped.reported_status,
        );
        const episodeId = hasEpisode ? randomUUID() : null;
        if (episodeId)
          await client.query(
            "INSERT INTO episodes(id,alumni_id,public_number,title,status,legacy_reported_status,legacy_source_date,legacy_source_time,legacy_source_timezone,lead_user_id,created_by,updated_by) VALUES($1,$2,$3,$4,'historique_a_verifier',$5,$6,$7,$8,$9,$9,$9)",
            [
              episodeId,
              alumniId,
              row.number,
              row.mapped.title || null,
              row.reported_status,
              row.date,
              row.mapped.time || null,
              row.mapped.timezone || null,
              actor.user.id,
            ],
          );
        await client.query(
          "INSERT INTO historical_import_rows(id,batch_id,source_row,source_hash,mapped_json,outcome,alumni_id,episode_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            randomUUID(),
            batchId,
            row.source_row,
            row.source_hash,
            JSON.stringify(row.mapped),
            matches[String(row.source_row)] &&
            matches[String(row.source_row)] !== "new"
              ? "linked"
              : "created",
            alumniId,
            episodeId,
          ],
        );
        if (episodeId)
          await client.query(
            "INSERT INTO business_events(id,entity_type,entity_id,action,actor_user_id,details) VALUES($1,'episode',$2,'historical.episode_imported',$3,$4)",
            [
              randomUUID(),
              episodeId,
              actor.user.id,
              JSON.stringify({
                batch_id: batchId,
                source_row: row.source_row,
                reported_status: row.reported_status,
              }),
            ],
          );
      }
      await client.query(
        "UPDATE historical_import_batches SET linked_count=$2 WHERE id=$1",
        [batchId, linked],
      );
      await client.query("COMMIT");
      return c.json({
        status: "imported",
        batch_id: batchId,
        imported: result.rows.length,
        linked,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      const code =
        error instanceof Error && error.message === "MATCH_CHANGED"
          ? "MATCH_CHANGED"
          : (error as { code?: string }).code === "23505"
            ? "SOURCE_CONFLICT"
            : "IMPORT_FAILED";
      return c.json({ error: { code } }, 409);
    } finally {
      client.release();
    }
  });
}
