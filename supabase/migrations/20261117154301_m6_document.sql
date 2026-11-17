CREATE TYPE "public"."document_kind" AS ENUM('admission_letter', 'id_card', 'ot_card');--> statement-breakpoint
CREATE TYPE "public"."document_reason" AS ENUM('approval', 'allocation', 'change', 'photo');--> statement-breakpoint
CREATE TABLE "document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"kind" "document_kind" NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"template_version" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" "document_reason" NOT NULL,
	CONSTRAINT "document_enrolment_kind_version" UNIQUE("enrolment_id","kind","version"),
	CONSTRAINT "document_version_positive" CHECK ("document"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;