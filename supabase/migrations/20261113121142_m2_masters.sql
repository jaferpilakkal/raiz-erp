CREATE TYPE "public"."charge_basis" AS ENUM('one_time', 'monthly');--> statement-breakpoint
CREATE TYPE "public"."fee_applies_to" AS ENUM('all_in_grade', 'new_admissions', 'selected');--> statement-breakpoint
CREATE TABLE "area" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "area_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "division" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"name" text NOT NULL,
	"class_teacher_id" uuid,
	"capacity" integer NOT NULL,
	CONSTRAINT "division_inst_year_grade_name" UNIQUE("institution_id","academic_year_id","grade_id","name"),
	CONSTRAINT "division_enrolment_key" UNIQUE("id","institution_id","academic_year_id","grade_id"),
	CONSTRAINT "division_capacity_positive" CHECK ("division"."capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "fee_type" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"name" text NOT NULL,
	"charge_basis" charge_basis NOT NULL,
	"applies_to" "fee_applies_to" NOT NULL,
	"sort_order" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "fee_type_inst_year_name" UNIQUE("institution_id","academic_year_id","name")
);
--> statement-breakpoint
CREATE TABLE "fee_type_amount" (
	"fee_type_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	CONSTRAINT "fee_type_amount_fee_type_id_grade_id_pk" PRIMARY KEY("fee_type_id","grade_id"),
	CONSTRAINT "fee_type_amount_amount_non_negative" CHECK ("fee_type_amount"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "grade" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sequence" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "grade_program_name" UNIQUE("program_id","name"),
	CONSTRAINT "grade_program_sequence" UNIQUE("program_id","sequence"),
	CONSTRAINT "grade_id_program" UNIQUE("id","program_id")
);
--> statement-breakpoint
CREATE TABLE "institution_program" (
	"institution_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	CONSTRAINT "institution_program_institution_id_program_id_pk" PRIMARY KEY("institution_id","program_id")
);
--> statement-breakpoint
CREATE TABLE "program" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "program_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "staff_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transport_rate" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"monthly_fee" integer NOT NULL,
	CONSTRAINT "transport_rate_inst_year_area" UNIQUE("institution_id","academic_year_id","area_id"),
	CONSTRAINT "transport_rate_monthly_fee_non_negative" CHECK ("transport_rate"."monthly_fee" >= 0)
);
--> statement-breakpoint
CREATE TABLE "tuition_rate" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"annual_new" integer NOT NULL,
	"annual_rereg" integer NOT NULL,
	CONSTRAINT "tuition_rate_inst_year_grade" UNIQUE("institution_id","academic_year_id","grade_id"),
	CONSTRAINT "tuition_rate_annual_new_non_negative" CHECK ("tuition_rate"."annual_new" >= 0),
	CONSTRAINT "tuition_rate_annual_rereg_non_negative" CHECK ("tuition_rate"."annual_rereg" >= 0)
);
--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_class_teacher_id_staff_member_id_fk" FOREIGN KEY ("class_teacher_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_institution_program_fk" FOREIGN KEY ("institution_id","program_id") REFERENCES "public"."institution_program"("institution_id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_grade_program_fk" FOREIGN KEY ("grade_id","program_id") REFERENCES "public"."grade"("id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_type_amount" ADD CONSTRAINT "fee_type_amount_fee_type_id_fee_type_id_fk" FOREIGN KEY ("fee_type_id") REFERENCES "public"."fee_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_type_amount" ADD CONSTRAINT "fee_type_amount_grade_id_grade_id_fk" FOREIGN KEY ("grade_id") REFERENCES "public"."grade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade" ADD CONSTRAINT "grade_program_id_program_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."program"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_program" ADD CONSTRAINT "institution_program_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "institution_program" ADD CONSTRAINT "institution_program_program_id_program_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."program"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate" ADD CONSTRAINT "transport_rate_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate" ADD CONSTRAINT "transport_rate_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate" ADD CONSTRAINT "transport_rate_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tuition_rate" ADD CONSTRAINT "tuition_rate_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tuition_rate" ADD CONSTRAINT "tuition_rate_institution_program_fk" FOREIGN KEY ("institution_id","program_id") REFERENCES "public"."institution_program"("institution_id","program_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tuition_rate" ADD CONSTRAINT "tuition_rate_grade_program_fk" FOREIGN KEY ("grade_id","program_id") REFERENCES "public"."grade"("id","program_id") ON DELETE no action ON UPDATE no action;