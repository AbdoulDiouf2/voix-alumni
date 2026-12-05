import type { Hono } from "hono";
import type { createDatabase } from "@voix-alumni/db";
import type { BusinessEnv } from "./lot2.js";

type Database = ReturnType<typeof createDatabase>;
export function registerDashboardRoutes(
  app: Hono<BusinessEnv>,
  database: Database,
  ensureWorkflow: (episodeId: string, role: string) => Promise<void>,
) {
  app.get("/api/v1/dashboard/worklist", async (c) => {
    const role = c.get("organizer").role;
    const production = role === "PRODUCTION";
    const visibility = production ? "AND e.handed_off_at IS NOT NULL" : "";
    const missing = await database.pool.query<{ id: string }>(
      `SELECT e.id FROM episodes e
       WHERE e.status NOT IN ('annule','cloture','historique_a_verifier')
         AND e.legacy_reported_status IS NULL ${visibility}
         AND NOT EXISTS (SELECT 1 FROM episode_tasks t WHERE t.episode_id=e.id)
       ORDER BY e.updated_at DESC LIMIT 12`,
    );
    for (const item of missing.rows) await ensureWorkflow(item.id, role);
    const [next, episodes, tasks, requests, contents, decisions] =
      await Promise.all([
        database.pool.query(
          `SELECT e.id,e.public_number,e.title,e.status,e.start_at_utc,e.event_timezone,a.full_name AS alumni_name
         FROM episodes e JOIN alumni a ON a.id=e.alumni_id
         WHERE e.start_at_utc>=now() AND e.status NOT IN ('annule','cloture') ${visibility}
         ORDER BY e.start_at_utc,e.id LIMIT 5`,
        ),
        database.pool.query(
          `SELECT e.id,e.public_number,e.title,e.status,e.start_at_utc,e.event_timezone,a.full_name AS alumni_name
         FROM episodes e JOIN alumni a ON a.id=e.alumni_id
         WHERE e.status NOT IN ('annule','cloture') AND e.legacy_reported_status IS NULL ${visibility}
         ORDER BY CASE WHEN e.start_at_utc IS NULL THEN 1 ELSE 0 END,e.start_at_utc,e.updated_at DESC LIMIT 8`,
        ),
        database.pool.query(
          `SELECT t.id,t.episode_id,t.stage,t.title,t.status,t.required,t.due_at,e.public_number,a.full_name AS alumni_name
         FROM episode_tasks t JOIN episodes e ON e.id=t.episode_id JOIN alumni a ON a.id=e.alumni_id
         WHERE t.owner_role=$1 AND t.status NOT IN ('terminee','ignoree') AND e.status NOT IN ('annule','cloture')
         ${visibility} ORDER BY (t.due_at IS NULL),t.due_at,t.required DESC LIMIT 12`,
          [role],
        ),
        database.pool.query(
          `SELECT r.id,r.episode_id,r.subject,r.status,r.due_at,r.responded_at,e.public_number,a.full_name AS alumni_name
         FROM information_requests r JOIN episodes e ON e.id=r.episode_id JOIN alumni a ON a.id=e.alumni_id
         WHERE r.status IN (${production ? "'ouverte','prise_en_charge','répondue'" : "'ouverte','prise_en_charge'"})
         AND e.status<>'cloture' ${visibility}
         ORDER BY CASE WHEN r.status='répondue' THEN 0 ELSE 1 END,(r.due_at IS NULL),r.due_at,r.created_at DESC LIMIT 12`,
        ),
        database.pool.query(
          `SELECT co.id,co.episode_id,co.kind,co.status,e.public_number,a.full_name AS alumni_name
         FROM episode_contents co JOIN episodes e ON e.id=co.episode_id JOIN alumni a ON a.id=e.alumni_id
         WHERE co.status IN (${production ? "'brouillon','a_relire','valide','pret_a_publier'" : "'a_relire'"})
         AND e.status NOT IN ('annule','cloture') ${visibility}
         ORDER BY co.updated_at DESC LIMIT 10`,
        ),
        production
          ? Promise.resolve({ rows: [] })
          : database.pool.query(
              `SELECT e.id,e.public_number,e.status,a.full_name AS alumni_name FROM episodes e JOIN alumni a ON a.id=e.alumni_id
         WHERE e.status='confirme' AND e.handed_off_at IS NULL ORDER BY e.start_at_utc NULLS LAST,e.created_at LIMIT 8`,
            ),
      ]);
    return c.json({
      role,
      next_episodes: next.rows,
      episodes: episodes.rows,
      tasks: tasks.rows,
      requests: requests.rows,
      contents: contents.rows,
      decisions: decisions.rows,
    });
  });
}
