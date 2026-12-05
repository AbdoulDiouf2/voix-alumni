# 08 — Modèle de données, relations et contraintes

> **Projet :** Voix d’Alumni Studio · **Édition :** 21 octobre 2026 · **Statut :** Modèle cible et état réalisé des Lots 1–2
> **Objet :** Donner les entités métier et les invariants de persistance pour PostgreSQL et Drizzle.
> **Référence UX :** `Docs/voix_alumni_studio_prototype.html` (maquette de démonstration validée ; ne pas la modifier automatiquement).


## Principes généraux

- Identifiants UUID serveur pour les objets métier ; les clés des tables Better Auth gardent le type exigé par sa configuration épinglée. Les FK d'acteur reprennent exactement ce type. `created_at`, `updated_at`, `created_by` et version de concurrence (entier) sur objets éditables.
- Métadonnées de suivi et d'audit séparées des documents sensibles ; suppression logique pour objets métier liés à des archives et rétention explicite pour données personnelles.
- Index et contraintes DB, pas seulement validations React.
- `Alumni` représente une personne ; `Episode` représente une session ; `EpisodeSpeaker` permet éventuellement de futurs épisodes multi-intervenants, **sans compliquer la V1 si un seul speaker par épisode suffit**.

## 1. Entités cœur

### Identités Better Auth et `organizer_memberships`

Better Auth détient ses tables `user`, `session`, `account` et `verification`, générées avec `auth@1.7.12` puis intégrées aux migrations Drizzle du Lot 1. Ne pas créer une seconde table de comptes avec mots de passe concurrents. `organizer_memberships` est une table métier distincte, provisionnée en privé ; une session Better Auth ne suffit pas à autoriser l'accès aux dossiers.

| Champ | Type | Contraintes |
|---|---|---|
| `user_id` | ID Better Auth | PK/FK vers `user.id` ; ne pas supposer UUID sans configuration explicite |
| `role` | enum métier | `RESPONSABLE`, `PRODUCTION`, attribué seulement par bootstrap privé |
| `active`, `created_at` | bool/timestamp | schéma Lot 1 ; `active` est vérifié côté Hono et avant création d’une session |


`security_events` est une table séparée (`id`, `user_id`, `action`, `occurred_at`) pour les actions de compte et de session, sans mot de passe ni jeton.

Email, identité Google et hash du mot de passe relèvent des tables Better Auth. La liste des personnes autorisées doit précéder leur première connexion ; une adresse Google vérifiée ne crée pas une autorisation métier. Le schéma exact de Better Auth est figé avec la version installée et les migrations `0000` à `0002`. PostgreSQL interdit un troisième rôle et deux comptes actifs pour un même rôle. Les champs `authorized_at`, `revoked_at`, `authorized_by` et `provisioning_ref` restent des extensions proposées, absentes du schéma Lot 1.

### `alumni`

| Champ | Type | Contraintes / remarques |
|---|---|---|
| `id` | UUID | PK |
| `full_name` | text | obligatoire, non vide |
| `promotion_year` | smallint ou text | année validée ; `null` autorisé au brouillon |
| `job_title`, `company`, `biography` | text | source et date de vérification recommandées |
| `linkedin_url` | text | URL optionnelle, jamais autorisation de scraping |
| `relation_status` | enum | voir doc 02 |
| `contact_notes` | text | interne et potentiellement sensible |
| `lead_user_id` | FK vers `user.id` | Responsable de la relation |
| `profile_photo_asset_id` | UUID FK assets | nullable |
| `archived_at`, `source_ref` | datetime/text | trace provenance |

**Coordonnées** (`email`, `phone`) : éviter de les collecter pour le MVP si inutile à Production ; si retenues, table séparée avec accès limité à Responsable, audit et chiffrement adapté au risque.

### `episodes`

| Champ | Type | Contraintes |
|---|---|---|
| `id` | UUID | PK |
| `public_number` | integer nullable | unique si attribué ; à figer à la confirmation selon règle métier |
| `alumni_id` | UUID FK | une personne pour V1 |
| `title`, `topic` | text | optionnels/progressifs |
| `status` | enum | machine du doc 02 |
| `start_at_utc` | timestamptz nullable | requis en état confirmé |
| `event_timezone` | text | identifiant IANA validé |
| `start_time_label_override` | text nullable | interdit comme source temporelle ; sert seulement si annotation éditoriale |
| `schedule_version` | integer | incrément au report |
| `lead_user_id`, `production_user_id` | FK vers `user.id` | rôles assignés |
| `handed_off_at`, `confirmed_at`, `held_at`, `closed_at` | timestamptz | transitions explicites |
| `meeting_url`, `feedback_url`, `youtube_url` | URL nullable | validées et non présumées actives |
| `recording_rights_status` | enum | autorisé/à_confirmer/refusé |
| `version`, `archived_at` | integer/datetime | concurrence/conservation |

**Important :** l'état « session passée » de la maquette ne suffit pas pour définir `held_at` ; date antérieure et réalisation confirmée sont deux faits différents.

### `task_definitions`, `episode_tasks`

- `task_definitions`: `key`, `stage_index(1..8)`, `title`, `default_owner_role`, `required`, `relative_due_rule`, `template_version`, `active`.
- `episode_tasks`: `id`, `episode_id`, `definition_key`, `owner_user_id`, `status`, `due_at_utc`, `completed_by`, `completed_at`, `proof_asset_id`, `comment`, `blocked_reason`, `version`.
- Unique `(episode_id, definition_key, template_version)` ; les tâches sont **snapshottées** à la création pour éviter qu'un changement de modèle ne réécrive les archives.

### `information_requests`

`id`, `episode_id`, `requested_by_id`, `assigned_to_id` (**toujours la Responsable pour demandes concernant l'alumni**), `subject`, `questions_json` ou table `request_items`, `status`, `response_text`, `responded_by/at`, `resolved_by/at`, `due_at`, `version`.

**Invariant serveur :** `assigned_to_id = episode.lead_user_id` sur demande concernant l'alumni ; aucun champ `external_recipient`.

### `content_items` et `content_versions`

- `content_items`: `id`, `episode_id`, `type` (`announcement`, `reminder`, `thanks_immediate`, `thanks_final`, `replay_message`, `poster_announcement`, `poster_thanks`, `interview_script`), `status`, `current_version_id`.
- `content_versions`: `id`, `content_item_id`, `version_no`, `template_key/version`, `body`, `variables_snapshot_json`, `asset_id nullable`, `created_by/at`, `approved_by/at`, `approval_invalidated_at`, `content_hash`.
- Une version publiée reste figée ; une modification crée une nouvelle version, avec nouvelle validation.

### `publications`

`id`, `episode_id`, `content_version_id`, `channel` (`whatsapp_community`, `whatsapp_group`, `email`, `other`), `status`, `planned_at`, `confirmed_at`, `confirmed_by`, `external_url`, `proof_asset_id`, `correction_of_id nullable`.

**Invariant :** publication constatée possible seulement pour une version validée ; `copied_at` et `exported_at` ne créent **jamais** `confirmed_at`.

### `assets`

`id`, `episode_id nullable`, `alumni_id nullable`, `kind`, `storage_key`, `storage_provider`, `bucket_scope` (`dev`/`prod`), `original_filename`, `mime_type`, `byte_size`, `sha256`, `uploaded_by/at`, `rights_status`, `rights_basis_note`, `deleted_at nullable`, `version`. Les clés d'objet restent opaques et les URLs signées ne sont pas persistées.

Types : portrait, logo, affiche, transcript, recording_reference, feedback_import, document. Les liens YouTube sont des références de médias externes, sans upload forcé de la vidéo dans le VPS.

`media_consents` : `id`, `subject_id/episode_id`, `asset_id nullable`, `purpose` (`portrait_announcement`, `recording`, `replay`, `quote`, etc.), `status` (`unknown/requested/granted/refused/revoked`), `scope`, `evidence_ref`, `recorded_by/at`, `revoked_at`. Un consentement pour une finalité ne vaut pas accord universel ; le retrait invalide les nouveaux accès/publications concernés.

### `interview_questions`

`id`, `episode_id nullable` (null = bibliothèque générique), `category`, `body`, `sort_order`, `priority`, `source_note`, `created_by`. Pour un épisode : snapshot indépendant de la bibliothèque.

### `feedback_forms`, `feedback_questions`, `feedback_responses`, `feedback_imports`

- Formulaire natif V1 : `episode_id`, version de questions, statut `draft/open/closed`, jeton public opaque stocké sous forme de hash, ouverture/fermeture et consentement/version de notice. Questions ordonnées et typées, sans collecte d'identité obligatoire.
- Réponses natives : `form_id`, `submitted_at`, données validées minimisées, consentement/notice référencés, source `native` ; ni `user_id` organisateur ni contact alumni créé. Anonymes par défaut, identité collectée seulement si la question est explicitement activée. Prévoir `deleted_at` ou suppression contrôlée des réponses individuelles et politique de rétention configurable par formulaire.
- Import : `file_checksum`, `episode_id`, `uploaded_at`, `mapping_version`, `raw_count`, `accepted_count`, `rejected_count` ; unique `(episode_id, file_checksum)` par défaut.
- Réponses importées : `source=historical_import`, `import_id`, empreinte de ligne ou identifiant source, date et valeurs acceptées ; pas de numéros de téléphone obligatoires pour donner son avis.
- Les agrégats conservés après suppression de réponses individuelles doivent être réellement anonymisés, sans cellule ou combinaison permettant de retrouver une personne.

## État réel du schéma au Lot 2

La migration Drizzle `0003_famous_swarm.sql`, appliquée aux bases isolées de développement et de test, crée `alumni`, `episodes`, `business_events`, `internal_notifications` et `media_assets`. Une fiche `alumni` n'exige aucun épisode ; plusieurs épisodes peuvent référencer la même fiche. `promotion_year` est actuellement du texte nullable. `version` sert aux mises à jour concurrentes ; `archived_at` archive la fiche sans détruire ses épisodes. Les champs `lead_user_id`, `created_by` et `updated_by` réfèrent aux comptes Better Auth.

`episodes` distingue `tentative_start_at` et `start_at_utc`, conserve `event_timezone` IANA, `schedule_version`, `status_reason`, `confirmed_at`, `handed_off_at`, `lead_user_id` et `production_user_id`. `public_number` est nullable jusqu'à confirmation, unique en base, et attribué sous verrou transactionnel. Le plancher local est 11 : les numéros 1–9 sont réalisés, 10 et 11 réservés selon l'indication du propriétaire ; les fiches historiques ne sont pas encore importées. Le numéro ne change pas au report.

`business_events` journalise création, édition, changement de relation, confirmation, report, annulation et relais avec auteur et horodatage. Les éditions enregistrent les noms des champs changés, jamais le contenu des notes de contact ; le report conserve l'ancienne et la nouvelle date UTC. `internal_notifications` contient le destinataire Production et un index d'unicité du relais par épisode. `media_assets` conserve fournisseur, portée du bucket, clé opaque, type, taille, empreinte et droit d'usage. Le port `PrivateObjectStore` existe dans `apps/api/src/storage.ts`. Aucun objet n'est téléversé, aucune URL signée n'est produite et aucun bucket R2 n'a été créé : les champs média ne valent pas preuve d'un stockage opérationnel.

Les champs cible de la section précédente absents du schéma Lot 2, notamment `held_at`, `closed_at`, `recording_rights_status`, `meeting_url`, `feedback_url`, `youtube_url` et `media_consents`, restent à développer dans leurs lots respectifs. L'historique des épisodes déjà réalisés est protégé par la machine d'états serveur : aucune route Lot 2 ne permet de déclarer un épisode réalisé ni de modifier cet état. Les notes de contact ne sont renvoyées par l'API qu'à Responsable.

### `notifications`, `reminder_jobs`, `audit_events`

- Notification interne : `recipient_user_id`, `event_type`, `resource_type/id`, `read_at`, `created_at` ; pas d'email externe dans V1.
- Job : `idempotency_key`, `episode_id`, `schedule_version`, `due_at`, `executed_at`, `status`, `attempts`, `last_error_redacted`.
- Audit append-only : `actor_user_id`, `action`, `entity_type/id`, `occurred_at`, `changes_redacted_json`, `request_id`.

## 2. Diagramme de relations

```mermaid
erDiagram
    USERS ||--|| ORGANIZER_MEMBERSHIPS : authorized_as
    USERS ||--o{ ALUMNI : follows
    ALUMNI ||--o{ EPISODES : invited_to
    USERS ||--o{ EPISODES : organizes
    EPISODES ||--o{ EPISODE_TASKS : tracks
    EPISODES ||--o{ INFORMATION_REQUESTS : requires
    EPISODES ||--o{ CONTENT_ITEMS : contains
    CONTENT_ITEMS ||--o{ CONTENT_VERSIONS : versions
    CONTENT_VERSIONS ||--o{ PUBLICATIONS : published_as
    EPISODES ||--o{ ASSETS : stores
    ALUMNI ||--o{ ASSETS : portrait
    EPISODES ||--o{ FEEDBACK_IMPORTS : imports
    EPISODES ||--o{ FEEDBACK_FORMS : collects
    FEEDBACK_FORMS ||--o{ FEEDBACK_RESPONSES : receives
    FEEDBACK_IMPORTS ||--o{ FEEDBACK_RESPONSES : contains
    EPISODES ||--o{ REMINDER_JOBS : schedules
    USERS ||--o{ NOTIFICATIONS : receives
```

## 3. Contraintes et index essentiels

- Unique `users.email`; `episodes.public_number` unique si not null ; `(episode_id, task definition)` unique ; checksum import.
- Index sur `episodes(start_at_utc,status)`, `episode_tasks(owner_user_id,status,due_at_utc)`, `information_requests(assigned_to_id,status)`, `publications(episode_id,status)`, `notifications(recipient_user_id,read_at)`.
- FKs restrictives sur historiques, pas de `ON DELETE CASCADE` généralisé vers audits/publications.
- Contrainte par service transactionnel : `approved` => validateur enregistré ; `published` => auteur, date, canal et version ; `held_at` seulement si statut réalisé ou ultérieur.
- Check sur le format MIME/size au service fichiers ; bloquer les chemins relatifs / traversées.

## 4. Concurrence et migrations

Utiliser `version` et `expected_version` sur mutations concurrentes ; renvoyer `409 Conflict` avec l'état actuel si divergence. Migrations numérotées, réversibles si possible ; migration destructive conditionnée à sauvegarde et approbation. Ne pas migrer le Google Sheets directement sans aperçu/idempotence.

## 5. Frontière de confidentialité et rétention

Conserver le minimum d'informations de contact, les réponses de feedback anonymisées dès que possible, logs sans PII, métadonnées de consentement photo/vidéo, suppression ciblée selon règles légales/organisationnelles **à valider avant prod**. Ni la présence d'un portrait dans WhatsApp ni une publication LinkedIn ne vaut automatiquement accord pour une nouvelle affiche.

Références : [workflow](02_WORKFLOWS_ET_REGLES_METIER.md) · [API](09_CONTRATS_API.md) · [sécurité](13_SECURITE_ET_CONFIDENTIALITE.md).
## Implémentation Lot 3 (locale, 21 octobre 2026)

Les migrations additives `0004` et `0005` créent `episode_tasks`, `information_requests`, `workflow_events`, `workflow_notifications` et `episode_stages`. Les tâches sont copiées depuis le modèle version 1 à la première ouverture du parcours, avec une clé stable par épisode ; les tâches ajoutées au dossier ont une clé `custom_…`. L'auteur, la date de fin, le dernier auteur et la version de concurrence sont conservés. Les échéances relatives suivent `schedule_version` tant que la tâche n'est pas terminée ; une échéance éditée manuellement perd sa règle relative. Les étapes ont une validation explicite distincte du statut des tâches. Modifier une tâche substantielle ou ajouter une tâche obligatoire invalide une étape validée. Les demandes ne portent qu'un destinataire interne, la Responsable de l'épisode. Une réponse ne met jamais à jour automatiquement le profil alumni. Les notifications du Lot 3 possèdent un événement source unique et un état de lecture propre au destinataire. Aucune de ces tables ne matérialise une publication ou un message externe.

À la lecture du parcours, trois tâches prédéfinies intactes peuvent être synchronisées avec un événement métier vérifiable : prise de contact effective, confirmation de l'épisode et relais à la Production. La synchronisation exige la version et le titre du modèle, le propriétaire initial, un statut encore « à faire » et une version non modifiée ; elle ne touche donc pas les tâches adaptées ou personnalisées. Elle est transactionnelle, idempotente, et crée un événement `task.synchronized` avec la référence de l'événement source, son auteur et son horodatage. « Créer et vérifier la fiche » et les autres tâches demandant un jugement humain restent manuelles. La fin des tâches ne valide jamais l'étape automatiquement. Les états de présentation sont « À venir », « En cours », « Tâches terminées » et « Étape validée » ; plusieurs étapes peuvent être actives simultanément.

## Implémentation locale du Lot 4 (21 octobre 2026)

Les migrations additives `0006`–`0008` étendent `media_assets` (version, preuve de droits, remplacement, suppression logique) et créent `media_consents`, `episode_contents`, `content_revisions` et `content_publications`. Un contenu conserve son type, son statut éditorial, sa version, les champs ajustés, une copie des valeurs source de l'épisode/intervenant, la version de calendrier, les références portrait/export, les auteurs et dates. Chaque mutation éditoriale ajoute une révision ; la publication constatée enregistre canal, auteur, date, version et preuve facultative séparément de l'export. La référence d'un portrait seul ne constitue pas un consentement : la finalité annonce ou remerciement et sa portée sont enregistrées explicitement.

Les anciennes communications restent dans l'historique après report ou modification de la fiche. La lecture signale leur source périmée, et l'API refuse une nouvelle validation, un export ou une publication tant qu'un nouveau brouillon n'est pas créé. Le parcours peut synchroniser les tâches prédéfinies intactes `affiche`, `texte`, `validation`, `publication`, `merci` et `visuel_final` lorsque la preuve éditoriale correspondante existe ; l'annulation de droits ou de consentement rouvre les tâches d'affiche concernées avec audit. Aucune étape n'est validée automatiquement.

## Implémentation locale du Lot 5 (22 octobre 2026)

Les migrations additives `0009`–`0011` créent `session_plans`, `session_questions`, `session_reminders`, `feedback_forms`, `feedback_policies`, `feedback_form_versions`, `feedback_responses`, `feedback_imports`, `episode_replays`, `episode_transcripts`, `episode_quotes` et `episode_closures`. Aucun enregistrement des Lots précédents n'est supprimé. Le calendrier et ses rappels utilisent la version de calendrier de l'épisode ; un rappel exécuté reste figé en cas de report, un rappel non exécuté perd sa date jusqu'à reconfirmation, puis suit le nouveau fuseau IANA. L'accès Teams est une vérification humaine tracée, distincte d'une vérification technique Microsoft.

Une instance de feedback conserve son état, sa version courante, sa notice, sa durée de conservation, ses dates d'ouverture/fermeture et le hachage du jeton public. Chaque version de formulaire conserve les questions avec identifiants stables, la version du modèle et de la notice, l'auteur et la validation éventuelle. Chaque réponse pointe sur la version présentée ; `source` distingue `native` et `legacy`, `dedupe_hash` sert à l'idempotence, et `deleted_at`/`deleted_by` conservent la trace d'une suppression du contenu. Le CSV d'import conserve empreinte, mapping et rapport, sans être lui-même stocké. La purge de rétention est une action manuelle confirmée et auditée ; sa planification automatique reste non mise en œuvre.

Le replay est une référence YouTube saisie manuellement avec visibilité, disponibilité, droits et preuve. Une transcription TXT/VTT/SRT est un objet privé via l'adaptateur de stockage, lié à une ressource média PostgreSQL et à une version immuable d'import ; sa correction et sa relecture sont attribuées. Une citation porte texte exact, provenance et approbation Responsable. La clôture conserve les exceptions motivées, son préparateur et son approbateur ; l'épisode passe à `cloture` seulement par validation explicite. Les tâches prédéfinies intactes des étapes 5–8 ne se synchronisent que sur des événements vérifiables et restent séparées de la validation d'étape.

## Ajout Lot 6A — historique non vérifié

Migration additive `0017` : `episodes.legacy_reported_status`, `legacy_source_date`, `legacy_source_time`, `legacy_source_timezone` conservent la déclaration source sans alimenter `confirmed_at`, `start_at_utc`, droits, tâches ou publications. Le statut `historique_a_verifier` isole les épisodes repris des transitions opérationnelles. `historical_import_batches` conserve source, empreinte, mapping, nombre de lignes, auteur et date ; `historical_import_rows` conserve numéro de ligne, empreinte, données mappées, résultat du rapprochement et références créées. Une contrainte unique sur source + empreinte assure l'idempotence, en complément du verrou transactionnel. Les colonnes ne contiennent aucune preuve de consentement.
