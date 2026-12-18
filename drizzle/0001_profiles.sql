CREATE TABLE "profiles" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"profile" jsonb NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "profile_override" jsonb;