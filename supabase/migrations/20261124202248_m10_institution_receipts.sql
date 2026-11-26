ALTER TABLE "institution" ADD COLUMN "trn" text;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "bank_name" text;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "bank_account_name" text;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "bank_account_no" text;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "iban" text;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "receipt_no_format" text;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "credit_note_format" text;--> statement-breakpoint
-- Completed by hand (plan M10, migration 2): the rows exist, so the formats come from each short code first.
UPDATE "institution" SET "receipt_no_format" = "short_code" || '-T{T}-{YYYY}-{NNNN}', "credit_note_format" = "short_code" || '-CN-{YYYY}-{NNNN}';--> statement-breakpoint
ALTER TABLE "institution" ALTER COLUMN "receipt_no_format" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ALTER COLUMN "credit_note_format" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "receipt_no_start" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "credit_note_start" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ADD CONSTRAINT "institution_receipt_no_start_range" CHECK ("institution"."receipt_no_start" between 1 and 999999);--> statement-breakpoint
ALTER TABLE "institution" ADD CONSTRAINT "institution_credit_note_start_range" CHECK ("institution"."credit_note_start" between 1 and 999999);