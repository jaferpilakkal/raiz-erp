CREATE TYPE "public"."teacher_remark_kind" AS ENUM('appreciation', 'remark');--> statement-breakpoint
CREATE TABLE "teacher_remark" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"kind" "teacher_remark_kind" NOT NULL,
	"text" text NOT NULL,
	"path" text,
	"file_name" text,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "teacher_remark_text" CHECK (trim("teacher_remark"."text") <> ''),
	CONSTRAINT "teacher_remark_path" CHECK ("teacher_remark"."path" like "teacher_remark"."institution_id"::text || '/%' and "teacher_remark"."path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$'),
	CONSTRAINT "teacher_remark_file" CHECK (("teacher_remark"."path" is null) = ("teacher_remark"."file_name" is null)),
	CONSTRAINT "teacher_remark_removed" CHECK (("teacher_remark"."removed_at" is null) = ("teacher_remark"."removed_by" is null))
);
--> statement-breakpoint
ALTER TABLE "teacher_remark" ADD CONSTRAINT "teacher_remark_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_remark" ADD CONSTRAINT "teacher_remark_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "teacher_remark_staff" ON "teacher_remark" USING btree ("staff_id","added_at");--> statement-breakpoint
-- A remark is removed, never deleted (gap 10).
CREATE TRIGGER teacher_remark_no_delete BEFORE DELETE ON public.teacher_remark FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER teacher_remark_no_truncate BEFORE TRUNCATE ON public.teacher_remark FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_teacher_remark AFTER INSERT OR UPDATE OR DELETE ON public.teacher_remark FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.teacher_remark ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.teacher_remark FROM anon, authenticated;
--> statement-breakpoint
-- The Teachers portal's files (decision 8). Private: no policies on storage.objects, so only the server reads or writes it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('teachers', 'teachers', false, 2097152, ARRAY['application/pdf','image/jpeg','image/png'])
ON CONFLICT (id) DO NOTHING;
