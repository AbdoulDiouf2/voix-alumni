import { Children, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  FileText,
  Inbox,
  ListTodo,
} from "lucide-react";
import type { Organizer } from "@voix-alumni/contracts";
import { WorkflowInbox } from "./Lot2";

type Episode = {
  id: string;
  public_number: number | null;
  title: string | null;
  status: string;
  start_at_utc: string | null;
  event_timezone: string | null;
  alumni_name: string;
};
type Task = {
  id: string;
  episode_id: string;
  stage: number;
  title: string;
  status: string;
  required: boolean;
  due_at: string | null;
  public_number: number | null;
  alumni_name: string;
};
type Request = {
  id: string;
  episode_id: string;
  subject: string;
  status: string;
  due_at: string | null;
  responded_at: string | null;
  public_number: number | null;
  alumni_name: string;
};
type Content = {
  id: string;
  episode_id: string;
  kind: string;
  status: string;
  public_number: number | null;
  alumni_name: string;
};
type Decision = {
  id: string;
  public_number: number | null;
  status: string;
  alumni_name: string;
};
type Worklist = {
  role: Organizer["role"];
  next_episodes: Episode[];
  episodes: Episode[];
  tasks: Task[];
  requests: Request[];
  contents: Content[];
  decisions: Decision[];
};
const episodeLabel = (item: {
  public_number: number | null;
  alumni_name: string;
}) =>
  `${item.public_number ? `N° ${item.public_number} · ` : ""}${item.alumni_name}`;
function date(value: string | null, zone: string | null) {
  if (!value) return "Date à confirmer";
  try {
    return (
      new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: zone ?? "Europe/Paris",
      }).format(new Date(value)) + (zone ? ` · ${zone}` : "")
    );
  } catch {
    return "Date à vérifier";
  }
}
function Panel({
  title,
  subtitle,
  empty,
  children,
}: {
  title: string;
  subtitle?: string;
  empty: string;
  children: ReactNode;
}) {
  return (
    <section className="card worklist-panel">
      <div className="worklist-head">
        <h2>{title}</h2>
        {subtitle && <span>{subtitle}</span>}
      </div>
      {Children.toArray(children).length ? (
        children
      ) : (
        <p className="worklist-empty">{empty}</p>
      )}
    </section>
  );
}
function Action({
  to,
  title,
  meta,
  tag,
}: {
  to: string;
  title: string;
  meta: string;
  tag?: string;
}) {
  return (
    <Link className="worklist-action" to={to}>
      <span>
        <strong>{title}</strong>
        <small>{meta}</small>
      </span>
      {tag && <em>{tag}</em>}
      <ArrowRight size={17} aria-hidden="true" />
    </Link>
  );
}
export function OperationalDashboard({ organizer }: { organizer: Organizer }) {
  const [data, setData] = useState<Worklist | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/v1/dashboard/worklist", { credentials: "include" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Impossible de charger les priorités.");
        return response.json() as Promise<Worklist>;
      })
      .then((value) => {
        if (active) setData(value);
      })
      .catch((cause) => {
        if (active)
          setError(
            cause instanceof Error ? cause.message : "Erreur de chargement",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [organizer.role]);
  const lead = organizer.role === "RESPONSABLE";
  const first = organizer.name.trim().split(/\s+/)[0];
  return (
    <div className="operational-dashboard">
      <header className="page-header">
        <span className="eyebrow">
          {lead
            ? "Relations alumni et animation"
            : "Production et coordination"}
        </span>
        <h1>{first ? `Bonjour, ${first}` : "Bonjour à vous"}</h1>
        <p>
          {lead
            ? "Vos épisodes, demandes et validations à traiter."
            : "Vos dossiers transmis et les prochaines actions de production."}
        </p>
      </header>
      {loading && (
        <section className="card worklist-panel" role="status">
          <h2>Chargement du tableau de bord…</h2>
          <div className="skeleton-list">
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </section>
      )}
      {error && (
        <section className="card worklist-panel" role="alert">
          <h2>Tableau de bord indisponible</h2>
          <p>{error} Rechargez la page pour réessayer.</p>
        </section>
      )}
      {data && (
        <>
          <WorkflowInbox />
          <div className="worklist-primary">
            <Panel
              title="Prochain épisode"
              empty="Aucun épisode à venir avec une date confirmée."
            >
              {data.next_episodes[0] && (
                <Action
                  to={`/episodes/${data.next_episodes[0].id}`}
                  title={episodeLabel(data.next_episodes[0])}
                  meta={date(
                    data.next_episodes[0].start_at_utc,
                    data.next_episodes[0].event_timezone,
                  )}
                  tag="Ouvrir"
                />
              )}
            </Panel>
            <Panel
              title={lead ? "Demandes de Production" : "Demandes internes"}
              subtitle={
                data.requests.length
                  ? `${data.requests.length} à suivre`
                  : undefined
              }
              empty={
                lead
                  ? "Aucune demande en attente de réponse."
                  : "Aucune demande ouverte ou réponse à reprendre."
              }
            >
              {data.requests.slice(0, 5).map((item) => (
                <Action
                  key={item.id}
                  to={`/episodes/${item.episode_id}#request-${item.id}`}
                  title={item.subject}
                  meta={episodeLabel(item)}
                  tag={
                    item.status === "répondue"
                      ? "Réponse reçue"
                      : lead
                        ? "À répondre"
                        : "En attente"
                  }
                />
              ))}
            </Panel>
          </div>
          <div className="worklist-grid">
            <Panel
              title="Mes tâches"
              subtitle={
                data.tasks.length
                  ? `${Math.min(data.tasks.length, 5)} priorités affichées`
                  : undefined
              }
              empty="Aucune tâche à traiter dans les dossiers accessibles."
            >
              {data.tasks.slice(0, 5).map((item) => (
                <Action
                  key={item.id}
                  to={`/episodes/${item.episode_id}#task-${item.id}`}
                  title={item.title}
                  meta={`${episodeLabel(item)} · ${item.due_at ? date(item.due_at, null) : "sans échéance"}`}
                  tag={
                    item.due_at && new Date(item.due_at) < new Date()
                      ? "En retard"
                      : item.required
                        ? "Obligatoire"
                        : undefined
                  }
                />
              ))}
            </Panel>
            <Panel
              title={lead ? "Validations et relais" : "Contenus à finaliser"}
              empty={
                lead
                  ? "Aucun relais ou contenu à valider."
                  : "Aucun contenu en préparation."
              }
            >
              {lead &&
                data.decisions.map((item) => (
                  <Action
                    key={item.id}
                    to={`/episodes/${item.id}`}
                    title={episodeLabel(item)}
                    meta="Participation confirmée · dossier non transmis"
                    tag="Transmettre"
                  />
                ))}
              {data.contents.slice(0, 6).map((item) => (
                <Action
                  key={item.id}
                  to={`/${item.kind.startsWith("poster") ? "studio" : "communications"}?episode=${item.episode_id}`}
                  title={episodeLabel(item)}
                  meta={item.kind.replaceAll("_", " ")}
                  tag={item.status === "a_relire" ? "À valider" : "À préparer"}
                />
              ))}
            </Panel>
            <Panel
              title={lead ? "Épisodes à suivre" : "Dossiers transmis"}
              empty={
                lead
                  ? "Aucun dossier actif."
                  : "Aucun dossier reçu de la Responsable."
              }
            >
              {data.episodes.slice(0, 5).map((item) => (
                <Action
                  key={item.id}
                  to={`/episodes/${item.id}`}
                  title={episodeLabel(item)}
                  meta={
                    item.start_at_utc
                      ? date(item.start_at_utc, item.event_timezone)
                      : "Date à confirmer"
                  }
                  tag={item.status.replaceAll("_", " ")}
                />
              ))}
            </Panel>
            <section className="card worklist-panel worklist-shortcuts">
              <h2>Accès rapide</h2>
              <Link to="/episodes">
                <CalendarDays size={18} /> Tous les épisodes{" "}
                <ArrowRight size={15} />
              </Link>
              <Link to="/intervenants">
                <Inbox size={18} /> Vivier alumni <ArrowRight size={15} />
              </Link>
              <Link to="/mediatheque">
                <FileText size={18} /> Ressources des épisodes{" "}
                <ArrowRight size={15} />
              </Link>
              {lead && (
                <Link to="/historique/importer">
                  <ListTodo size={18} /> Reprise historique{" "}
                  <ArrowRight size={15} />
                </Link>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
