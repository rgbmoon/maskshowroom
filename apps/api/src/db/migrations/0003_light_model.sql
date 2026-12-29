ALTER TABLE "models" ADD COLUMN "light_sha256" text;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "light_size_bytes" integer;--> statement-breakpoint
ALTER TABLE "models" ADD COLUMN "report" jsonb;