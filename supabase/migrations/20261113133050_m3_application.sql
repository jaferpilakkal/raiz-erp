CREATE TYPE "public"."admission_type" AS ENUM('new', 're_registration');--> statement-breakpoint
CREATE TYPE "public"."application_source" AS ENUM('public_form', 'manual');--> statement-breakpoint
CREATE TYPE "public"."application_status" AS ENUM('submitted', 'needs_info', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('girl', 'boy');--> statement-breakpoint
CREATE TYPE "public"."sibling_verdict" AS ENUM('verified', 'not_eligible');--> statement-breakpoint
CREATE TABLE "application" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"admission_type" "admission_type" NOT NULL,
	"status" "application_status" DEFAULT 'submitted' NOT NULL,
	"source" "application_source" NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_by_user_id" uuid,
	"student_name" text NOT NULL,
	"dob" date NOT NULL,
	"gender" "gender" NOT NULL,
	"nationality_state" text NOT NULL,
	"emirates_id" text,
	"emirates_id_valid_to" date,
	"email" text NOT NULL,
	"mobile" text NOT NULL,
	"whatsapp" text,
	"photo_path" text,
	"father_name" text,
	"father_profession" text,
	"father_mobile" text,
	"father_whatsapp" text,
	"father_email" text,
	"mother_name" text,
	"mother_profession" text,
	"mother_mobile" text,
	"mother_whatsapp" text,
	"mother_email" text,
	"previous_school" text NOT NULL,
	"completed_class" text NOT NULL,
	"school_country" text,
	"curriculum" text,
	"medical_info" text NOT NULL,
	"area_id" uuid NOT NULL,
	"villa_details" text NOT NULL,
	"transport_opt_in" boolean NOT NULL,
	"pickup_point" text,
	"claimed_admission_no" text,
	"sibling_claimed" boolean NOT NULL,
	"sibling_claim_text" text,
	"admission_no" text,
	"admission_date" date,
	"sibling_verdict" "sibling_verdict",
	"needs_info_note" text,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"decided_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "application_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL,
	"hits" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_submitted_by_user_id_user_profile_user_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_reviewed_by_user_profile_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_institution_program_fk" FOREIGN KEY ("institution_id","program_id") REFERENCES "public"."institution_program"("institution_id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_grade_program_fk" FOREIGN KEY ("grade_id","program_id") REFERENCES "public"."grade"("id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "application_open_admission_no" ON "application" USING btree ("admission_no") WHERE "application"."status" in ('submitted', 'needs_info');--> statement-breakpoint
CREATE INDEX "application_inst_status_submitted" ON "application" USING btree ("institution_id","status","submitted_at");--> statement-breakpoint
CREATE INDEX "application_name_dob" ON "application" USING btree (lower(trim("student_name")),"dob");