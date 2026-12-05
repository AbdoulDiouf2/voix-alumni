CREATE TABLE "historical_import_batches" (
	"id" text PRIMARY KEY NOT NULL,
	"source_name" text NOT NULL,
	"file_hash" text NOT NULL,
	"mapping_json" text NOT NULL,
	"row_count" integer NOT NULL,
	"imported_count" integer NOT NULL,
	"linked_count" integer NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "historical_import_rows" (
	"id" text PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"source_row" integer NOT NULL,
	"source_hash" text NOT NULL,
	"mapped_json" text NOT NULL,
	"outcome" text NOT NULL,
	"alumni_id" text,
	"episode_id" text
);
--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "legacy_reported_status" text;--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "legacy_source_date" text;--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "legacy_source_time" text;--> statement-breakpoint
ALTER TABLE "episodes" ADD COLUMN "legacy_source_timezone" text;--> statement-breakpoint
ALTER TABLE "historical_import_batches" ADD CONSTRAINT "historical_import_batches_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historical_import_rows" ADD CONSTRAINT "historical_import_rows_batch_id_historical_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."historical_import_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historical_import_rows" ADD CONSTRAINT "historical_import_rows_alumni_id_alumni_id_fk" FOREIGN KEY ("alumni_id") REFERENCES "public"."alumni"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historical_import_rows" ADD CONSTRAINT "historical_import_rows_episode_id_episodes_id_fk" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "historical_import_file_idx" ON "historical_import_batches" USING btree ("source_name","file_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "historical_import_row_idx" ON "historical_import_rows" USING btree ("batch_id","source_row");