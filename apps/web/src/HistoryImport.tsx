import { useState } from "react";
import { Link } from "react-router-dom";
import type { Organizer } from "@voix-alumni/contracts";

type Key =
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
const fields: { key: Key; label: string }[] = [
  { key: "full_name", label: "Nom de l’intervenant *" },
  { key: "promotion_year", label: "Promotion" },
  { key: "job_title", label: "Fonction" },
  { key: "company", label: "Entreprise" },
  { key: "number", label: "Numéro d’épisode" },
  { key: "title", label: "Titre de l’épisode" },
  { key: "date", label: "Date historique" },
  { key: "time", label: "Heure historique" },
  { key: "timezone", label: "Fuseau IANA" },
  { key: "reported_status", label: "Statut déclaré dans la source" },
];
type Row = {
  source_row: number;
  mapped: Record<Key, string>;
  date: string | null;
  number: number | null;
  reported_status: string;
  errors: string[];
  warnings: string[];
  candidates: {
    id: string;
    full_name: string;
    promotion_year: string | null;
  }[];
};
type Preview = {
  rows: Row[];
  headers: string[];
  preview_hash: string;
  already_imported: boolean;
  commit_allowed: boolean;
  summary: { total: number; errors: number; candidate_rows: number };
};
const reportedLabels: Record<string, string> = {
  reported_realized: "réalisé selon la source",
  reported_planned: "planifié selon la source",
  unknown: "inconnu dans la source",
};
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
function guess(headers: string[], key: Key) {
  const hints: Record<Key, string[]> = {
    full_name: ["alumni", "nom", "nomprenom", "fullname"],
    promotion_year: ["promo", "promotion"],
    job_title: ["fonction", "poste", "jobtitle"],
    company: ["entreprise", "societe", "company"],
    number: ["numeroepisode", "episode", "numero"],
    title: ["titre", "title", "theme"],
    date: ["datepresentation", "date", "sessiondate"],
    time: ["heure", "time"],
    timezone: ["fuseau", "timezone"],
    reported_status: ["statut", "status", "confirmation"],
  };
  return headers.find((h) => hints[key].includes(normalize(h))) ?? "";
}
function headersFrom(csv: string) {
  const first = csv.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0];
  const separator =
    (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0)
      ? ";"
      : ",";
  return first
    .split(separator)
    .map((x) => x.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
}
export function HistoryImport({ organizer }: { organizer: Organizer }) {
  const [csv, setCsv] = useState(""),
    [source, setSource] = useState(""),
    [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Partial<Record<Key, string>>>({}),
    [preview, setPreview] = useState<Preview | null>(null);
  const [matches, setMatches] = useState<Record<string, string>>({}),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  if (organizer.role !== "RESPONSABLE")
    return (
      <section className="card worklist-panel">
        <h1>Accès réservé à la Responsable</h1>
        <Link to="/">Retour au tableau de bord</Link>
      </section>
    );
  async function send(path: string, body: unknown) {
    const response = await fetch(`/api/v1/history-imports/${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.code ?? "Import impossible");
    return data;
  }
  async function loadFile(file: File | undefined) {
    setPreview(null);
    setError("");
    setSuccess("");
    if (!file) return;
    if (file.size > 1_000_000) {
      setError("CSV trop volumineux (1 Mo maximum).");
      return;
    }
    const text = await file.text(),
      names = headersFrom(text);
    setCsv(text);
    setSource(file.name);
    setHeaders(names);
    setMapping(
      Object.fromEntries(
        fields.map((f) => [f.key, guess(names, f.key)]),
      ) as Partial<Record<Key, string>>,
    );
  }
  async function runPreview() {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const result = (await send("preview", {
        source_name: source,
        csv,
        mapping,
      })) as Preview;
      setPreview(result);
      setMatches({});
    } catch (cause) {
      setPreview(null);
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    if (
      !preview ||
      !window.confirm(
        "Importer les lignes de cette prévisualisation dans la base de recette ? Aucune preuve métier ne sera créée.",
      )
    )
      return;
    setError("");
    setBusy(true);
    try {
      const result = await send("commit", {
        source_name: source,
        csv,
        mapping,
        preview_hash: preview.preview_hash,
        confirmed: true,
        matches,
      });
      setSuccess(
        result.status === "already_imported"
          ? "Ce fichier a déjà été importé."
          : "Import terminé : " + result.imported + " ligne(s).",
      );
      setPreview(null);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const unresolved = preview?.rows.some(
    (r) => r.candidates.length && !matches[String(r.source_row)],
  );
  return (
    <div className="history-import">
      <header className="page-header">
        <span className="eyebrow">Reprise historique</span>
        <h1>Prévisualiser un fichier CSV</h1>
        <p>
          La Responsable vérifie les rapprochements. Les informations importées
          restent déclarées, sans contact, accord ni publication validés.
        </p>
      </header>
      <section className="card worklist-panel">
        <h2>Source et colonnes</h2>
        <p>
          Utilisez un export autorisé. Ce fichier est analysé en mémoire ; seul
          un import confirmé crée des lignes. Aucun import réel n'est autorisé
          par défaut.
        </p>
        <label>
          Fichier CSV{" "}
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void loadFile(e.target.files?.[0])}
          />
        </label>
        {headers.length > 0 && (
          <>
            <p>
              {source} · {headers.length} colonnes
            </p>
            <div className="history-mapping">
              {fields.map((field) => (
                <label key={field.key}>
                  {field.label}
                  <select
                    value={mapping[field.key] ?? ""}
                    onChange={(e) => {
                      setMapping((current) => ({
                        ...current,
                        [field.key]: e.target.value,
                      }));
                      setPreview(null);
                    }}
                  >
                    <option value="">Colonne absente</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button
              className="btn primary"
              disabled={busy || !mapping.full_name}
              onClick={() => void runPreview()}
            >
              Prévisualiser sans enregistrer
            </button>
          </>
        )}
      </section>
      {error && (
        <p className="lot2-warning" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="lot2-success" role="status">
          {success}
        </p>
      )}
      {preview && (
        <section className="card worklist-panel">
          <h2>Rapport de rapprochement</h2>
          <p>
            {preview.summary.total} ligne(s) · {preview.summary.errors} avec
            erreur · {preview.summary.candidate_rows} avec fiche existante
            possible.
          </p>
          {preview.already_imported && (
            <p className="lot2-warning">
              Ce fichier source a déjà été importé.
            </p>
          )}
          {!preview.commit_allowed && (
            <p className="lot2-warning">
              Import réel désactivé : autorisation explicite requise après
              examen de ce rapport.
            </p>
          )}
          <div className="history-rows">
            {preview.rows.map((row) => (
              <article key={row.source_row} className="history-row">
                <h3>
                  Ligne {row.source_row} ·{" "}
                  {row.mapped.full_name || "Nom absent"}
                </h3>
                <p>
                  {row.number ? `Épisode n° ${row.number} · ` : ""}
                  {row.date ?? "date inconnue"}
                  {row.mapped.time ? ` à ${row.mapped.time}` : ""} · statut
                  source : {reportedLabels[row.reported_status] ?? "à vérifier"}
                </p>
                {row.errors.map((x) => (
                  <p key={x} className="lot2-warning">
                    {x}
                  </p>
                ))}
                {row.warnings.map((x) => (
                  <p key={x} className="muted">
                    {x}
                  </p>
                ))}
                {row.candidates.length > 0 && (
                  <label>
                    Rapprochement à confirmer
                    <select
                      value={matches[String(row.source_row)] ?? ""}
                      onChange={(e) =>
                        setMatches((current) => ({
                          ...current,
                          [String(row.source_row)]: e.target.value,
                        }))
                      }
                    >
                      <option value="">Choisir</option>
                      <option value="new">Créer une personne distincte</option>
                      {row.candidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name} ·{" "}
                          {c.promotion_year ?? "promotion inconnue"}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </article>
            ))}
          </div>
          <button
            className="btn primary"
            disabled={
              busy ||
              preview.already_imported ||
              !preview.commit_allowed ||
              preview.summary.errors > 0 ||
              unresolved
            }
            onClick={() => void commit()}
          >
            Confirmer l’import de cette prévisualisation
          </button>
        </section>
      )}
    </div>
  );
}
