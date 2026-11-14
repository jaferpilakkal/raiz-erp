CREATE TYPE "public"."enrolment_status" AS ENUM('approved', 'enrolled', 'completed', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."student_status" AS ENUM('active', 'withdrawn', 'alumni');--> statement-breakpoint
CREATE TABLE "enrolment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"status" "enrolment_status" DEFAULT 'approved' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "enrolment_student_year" UNIQUE("student_id","academic_year_id")
);
--> statement-breakpoint
CREATE TABLE "student" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admission_no" text NOT NULL,
	"full_name" text NOT NULL,
	"dob" date NOT NULL,
	"gender" "gender" NOT NULL,
	"status" "student_status" DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "student_admission_no_unique" UNIQUE("admission_no"),
	CONSTRAINT "student_admission_no_normalised" CHECK ("student"."admission_no" = upper(btrim("student"."admission_no")))
);
--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "sibling_student_id" uuid;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "sibling_verified_by" uuid;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "sibling_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_institution_program_fk" FOREIGN KEY ("institution_id","program_id") REFERENCES "public"."institution_program"("institution_id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_grade_program_fk" FOREIGN KEY ("grade_id","program_id") REFERENCES "public"."grade"("id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_sibling_student_id_student_id_fk" FOREIGN KEY ("sibling_student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_sibling_verified_by_user_profile_user_id_fk" FOREIGN KEY ("sibling_verified_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_admission_no_normalised" CHECK ("application"."admission_no" = upper(btrim("application"."admission_no")));--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_parent_named" CHECK ("application"."father_name" is not null or "application"."mother_name" is not null);