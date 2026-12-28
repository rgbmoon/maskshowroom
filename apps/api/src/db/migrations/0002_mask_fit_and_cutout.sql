ALTER TABLE "models" ADD COLUMN "cutout_sha256" text;--> statement-breakpoint
ALTER TABLE "showrooms" ADD COLUMN "fit" jsonb DEFAULT '{"scale":1,"offset":[0,0,0],"rotation":[0,0,0]}'::jsonb NOT NULL;