ALTER TABLE "institution" ADD COLUMN "admission_no_format" text DEFAULT 'RZ-{YYYY}-{NNN}' NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "admission_no_start" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ADD CONSTRAINT "institution_admission_no_start_positive" CHECK ("institution"."admission_no_start" >= 1);