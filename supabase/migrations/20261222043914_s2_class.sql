CREATE TABLE "student_remark" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"kind" "teacher_remark_kind" NOT NULL,
	"text" text NOT NULL,
	"path" text,
	"file_name" text,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "student_remark_text" CHECK (trim("student_remark"."text") <> ''),
	CONSTRAINT "student_remark_path" CHECK ("student_remark"."path" like "student_remark"."institution_id"::text || '/%' and "student_remark"."path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$'),
	CONSTRAINT "student_remark_file" CHECK (("student_remark"."path" is null) = ("student_remark"."file_name" is null)),
	CONSTRAINT "student_remark_removed" CHECK (("student_remark"."removed_at" is null) = ("student_remark"."removed_by" is null))
);
--> statement-breakpoint
ALTER TABLE "student" RENAME COLUMN "medical_info" TO "health_conditions";--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "health_allergies" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "health_medication" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "health_notes" text;--> statement-breakpoint
ALTER TABLE "student_remark" ADD CONSTRAINT "student_remark_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_remark_enrolment" ON "student_remark" USING btree ("enrolment_id","added_at");--> statement-breakpoint
-- A remark is removed, never deleted (gap 10).
CREATE TRIGGER student_remark_no_delete BEFORE DELETE ON public.student_remark FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER student_remark_no_truncate BEFORE TRUNCATE ON public.student_remark FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_student_remark AFTER INSERT OR UPDATE OR DELETE ON public.student_remark FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.student_remark ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.student_remark FROM anon, authenticated;
