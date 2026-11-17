CREATE TYPE "public"."discount_kind" AS ENUM('sibling', 'officer');--> statement-breakpoint
CREATE TYPE "public"."fee_line_kind" AS ENUM('tuition', 'fee_type', 'transport', 'adhoc');--> statement-breakpoint
CREATE TYPE "public"."guardian_relation" AS ENUM('father', 'mother');--> statement-breakpoint
CREATE TYPE "public"."line_basis" AS ENUM('one_time', 'monthly', 'termly');--> statement-breakpoint
CREATE TABLE "discount" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fee_plan_id" uuid NOT NULL,
	"kind" "discount_kind" NOT NULL,
	"name" text NOT NULL,
	"percent" integer DEFAULT 0 NOT NULL,
	"flat_amount" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "discount_percent" CHECK ("discount"."percent" between 0 and 100),
	CONSTRAINT "discount_flat" CHECK ("discount"."flat_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "fee_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"admission_type" "admission_type" NOT NULL,
	"frozen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fee_plan_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fee_plan_id" uuid NOT NULL,
	"kind" "fee_line_kind" NOT NULL,
	"fee_type_id" uuid,
	"area_id" uuid,
	"label" text NOT NULL,
	"charge_basis" "line_basis" NOT NULL,
	"amount" integer NOT NULL,
	"standard_amount" integer,
	"is_overridden" boolean DEFAULT false NOT NULL,
	"is_removed" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "fee_plan_line_tuition_kept" CHECK ("fee_plan_line"."kind" <> 'tuition' or not "fee_plan_line"."is_removed"),
	CONSTRAINT "fee_plan_line_amounts" CHECK ("fee_plan_line"."amount" >= 0 and coalesce("fee_plan_line"."standard_amount", 0) >= 0),
	CONSTRAINT "fee_plan_line_fee_type" CHECK (("fee_plan_line"."kind" = 'fee_type') = ("fee_plan_line"."fee_type_id" is not null)),
	CONSTRAINT "fee_plan_line_termly" CHECK (("fee_plan_line"."kind" = 'tuition') = ("fee_plan_line"."charge_basis" = 'termly'))
);
--> statement-breakpoint
CREATE TABLE "guardian" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"relation" "guardian_relation" NOT NULL,
	"full_name" text NOT NULL,
	"profession" text,
	"mobile" text,
	"whatsapp" text,
	"email" text,
	CONSTRAINT "guardian_student_relation" UNIQUE("student_id","relation")
);
--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "fee_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "application_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "admission_type" "admission_type";--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "admission_date" date;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "transport_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "pickup_point" text;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "fee_plan_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "nationality_state" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "emirates_id" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "emirates_id_valid_to" date;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "mobile" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "whatsapp" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "photo_path" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "previous_school" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "completed_class" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "school_country" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "curriculum" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "medical_info" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "area_id" uuid;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "villa_details" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "created_from_application_id" uuid;--> statement-breakpoint
ALTER TABLE "discount" ADD CONSTRAINT "discount_fee_plan_id_fee_plan_id_fk" FOREIGN KEY ("fee_plan_id") REFERENCES "public"."fee_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discount" ADD CONSTRAINT "discount_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_grade_id_grade_id_fk" FOREIGN KEY ("grade_id") REFERENCES "public"."grade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_fee_plan_id_fee_plan_id_fk" FOREIGN KEY ("fee_plan_id") REFERENCES "public"."fee_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_fee_type_id_fee_type_id_fk" FOREIGN KEY ("fee_type_id") REFERENCES "public"."fee_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "discount_one_sibling" ON "discount" USING btree ("fee_plan_id") WHERE "discount"."kind" = 'sibling';--> statement-breakpoint
CREATE UNIQUE INDEX "fee_plan_line_fee_type" ON "fee_plan_line" USING btree ("fee_plan_id","fee_type_id") WHERE "fee_plan_line"."fee_type_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "fee_plan_line_one_per_kind" ON "fee_plan_line" USING btree ("fee_plan_id","kind") WHERE "fee_plan_line"."kind" in ('tuition', 'transport');--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_fee_plan_id_fee_plan_id_fk" FOREIGN KEY ("fee_plan_id") REFERENCES "public"."fee_plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_fee_plan_id_fee_plan_id_fk" FOREIGN KEY ("fee_plan_id") REFERENCES "public"."fee_plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_approved_by_user_profile_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student" ADD CONSTRAINT "student_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student" ADD CONSTRAINT "student_created_from_application_id_application_id_fk" FOREIGN KEY ("created_from_application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_fee_plan_id_unique" UNIQUE("fee_plan_id");--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_application_id_unique" UNIQUE("application_id");--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_fee_plan_id_unique" UNIQUE("fee_plan_id");