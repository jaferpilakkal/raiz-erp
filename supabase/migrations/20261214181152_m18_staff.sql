CREATE TYPE "public"."contract_type" AS ENUM('full_time', 'part_time', 'temporary');--> statement-breakpoint
CREATE TYPE "public"."hr_list_kind" AS ENUM('job_title', 'department', 'allowance', 'appraisal_teacher', 'appraisal_other');--> statement-breakpoint
CREATE TYPE "public"."leaving_reason" AS ENUM('resigned', 'contract_ended', 'terminated');--> statement-breakpoint
CREATE TYPE "public"."staff_file_kind" AS ENUM('emirates_id', 'passport', 'visa', 'work_permit', 'spouse_emirates_id');--> statement-breakpoint
CREATE TYPE "public"."staff_gender" AS ENUM('female', 'male');--> statement-breakpoint
CREATE TABLE "hr_list_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"kind" "hr_list_kind" NOT NULL,
	"name" text NOT NULL,
	"sort" smallint DEFAULT 1000 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "hr_list_item_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "hr_list_item_named" CHECK (nullif(trim("hr_list_item"."name"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "hr_setting" (
	"institution_id" uuid PRIMARY KEY NOT NULL,
	"employer_no" text,
	"pays_from_id" uuid,
	"routing_code" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_setting_employer_no" CHECK ("hr_setting"."employer_no" ~ '^[0-9]{13}$'),
	CONSTRAINT "hr_setting_routing_code" CHECK ("hr_setting"."routing_code" ~ '^[0-9]{9}$')
);
--> statement-breakpoint
CREATE TABLE "staff_file" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"kind" "staff_file_kind" NOT NULL,
	"number" text,
	"expires_on" date,
	"path" text,
	CONSTRAINT "staff_file_staff_kind" UNIQUE("staff_id","kind"),
	CONSTRAINT "staff_file_has" CHECK ("staff_file"."number" is not null or "staff_file"."expires_on" is not null or "staff_file"."path" is not null),
	CONSTRAINT "staff_file_path" CHECK ("staff_file"."path" ~ '^staff/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
);
--> statement-breakpoint
CREATE TABLE "staff_salary" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"from_month" date NOT NULL,
	"basic" integer NOT NULL,
	CONSTRAINT "staff_salary_staff_month" UNIQUE("staff_id","from_month"),
	CONSTRAINT "staff_salary_month" CHECK (extract(day from "staff_salary"."from_month") = 1),
	CONSTRAINT "staff_salary_basic" CHECK ("staff_salary"."basic" >= 0)
);
--> statement-breakpoint
CREATE TABLE "staff_salary_allowance" (
	"salary_id" uuid NOT NULL,
	"allowance_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	CONSTRAINT "staff_salary_allowance_salary_id_allowance_id_pk" PRIMARY KEY("salary_id","allowance_id"),
	CONSTRAINT "staff_salary_allowance_amount" CHECK ("staff_salary_allowance"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "dob" date;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "gender" "staff_gender";--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "nationality" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "mobile" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "emergency_mobile" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "photo_path" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "job_title_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "department_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "joined_on" date;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "contract_type" "contract_type";--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "probation_ends" date;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "contract_ends" date;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "ministry_no" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "bank" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "iban" text;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "last_day" date;--> statement-breakpoint
ALTER TABLE "staff_member" ADD COLUMN "leaving_reason" "leaving_reason";--> statement-breakpoint
ALTER TABLE "hr_list_item" ADD CONSTRAINT "hr_list_item_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_setting" ADD CONSTRAINT "hr_setting_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_setting" ADD CONSTRAINT "hr_setting_pays_from_fk" FOREIGN KEY ("pays_from_id","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_file" ADD CONSTRAINT "staff_file_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_salary" ADD CONSTRAINT "staff_salary_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_salary_allowance" ADD CONSTRAINT "staff_salary_allowance_salary_id_staff_salary_id_fk" FOREIGN KEY ("salary_id") REFERENCES "public"."staff_salary"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_salary_allowance" ADD CONSTRAINT "staff_salary_allowance_allowance_id_hr_list_item_id_fk" FOREIGN KEY ("allowance_id") REFERENCES "public"."hr_list_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_list_item_name" ON "hr_list_item" USING btree ("institution_id","kind",lower("name"));--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_user_id_user_profile_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_job_title_fk" FOREIGN KEY ("job_title_id","institution_id") REFERENCES "public"."hr_list_item"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_department_fk" FOREIGN KEY ("department_id","institution_id") REFERENCES "public"."hr_list_item"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_member_email" ON "staff_member" USING btree (lower("email"));--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_user_id_unique" UNIQUE("user_id");--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_complete" CHECK ("staff_member"."joined_on" is null or ("staff_member"."dob" is not null and "staff_member"."gender" is not null and nullif(trim("staff_member"."nationality"), '') is not null
        and nullif(trim("staff_member"."mobile"), '') is not null and nullif(trim("staff_member"."emergency_mobile"), '') is not null and "staff_member"."job_title_id" is not null
        and "staff_member"."department_id" is not null and nullif(trim("staff_member"."bank"), '') is not null and "staff_member"."iban" is not null));--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_iban" CHECK ("staff_member"."iban" ~ '^AE[0-9]{21}$');--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_ministry_no" CHECK ("staff_member"."ministry_no" ~ '^[0-9]{14}$');--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_email_trimmed" CHECK ("staff_member"."email" = trim("staff_member"."email") and "staff_member"."email" <> '');--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_photo" CHECK ("staff_member"."photo_path" ~ '^staff/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.jpg$');--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_left" CHECK (("staff_member"."last_day" is null) = ("staff_member"."leaving_reason" is null) and ("staff_member"."last_day" is null or "staff_member"."last_day" >= "staff_member"."joined_on"));--> statement-breakpoint
-- HR's short lists as drawn (H13), for every institution; the points are examples until the client sends their form.
CREATE FUNCTION public.hr_lists_for(p_institution uuid) RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO hr_list_item (institution_id, kind, name, sort)
  SELECT p_institution, kind::hr_list_kind, name, n
  FROM (VALUES
    (1, 'job_title', 'Academic coordinator'),
    (2, 'job_title', 'Teacher, Maths'),
    (3, 'job_title', 'Teacher, Science'),
    (4, 'job_title', 'Teacher, English'),
    (5, 'job_title', 'Teacher, Islamic'),
    (6, 'job_title', 'Teacher, Arabic'),
    (7, 'job_title', 'Teacher, PE'),
    (8, 'job_title', 'Class teacher'),
    (9, 'job_title', 'HR officer'),
    (10, 'job_title', 'Accountant'),
    (11, 'job_title', 'Admission officer'),
    (12, 'job_title', 'Office assistant'),
    (13, 'department', 'Academic'),
    (14, 'department', 'Office'),
    (15, 'allowance', 'Housing'),
    (16, 'allowance', 'Transport'),
    (17, 'appraisal_teacher', 'Lessons and preparation'),
    (18, 'appraisal_teacher', 'Work with the children'),
    (19, 'appraisal_teacher', 'Punctuality'),
    (20, 'appraisal_teacher', 'Teamwork'),
    (21, 'appraisal_teacher', 'Records and reports'),
    (22, 'appraisal_other', 'Quality of work'),
    (23, 'appraisal_other', 'Reliability'),
    (24, 'appraisal_other', 'Punctuality'),
    (25, 'appraisal_other', 'Teamwork'),
    (26, 'appraisal_other', 'Service to parents')
  ) AS list (n, kind, name);
$$;
--> statement-breakpoint
CREATE FUNCTION public.institution_hr_lists() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM hr_lists_for(NEW.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- A line keeps its list and its institution; only its name and whether it is in use change. Never deleted: records name it.
CREATE FUNCTION public.hr_list_item_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.institution_id, NEW.kind) IS DISTINCT FROM (OLD.id, OLD.institution_id, OLD.kind) THEN
    RAISE EXCEPTION 'hr_list_item_fixed';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER hr_list_item_guard BEFORE UPDATE ON public.hr_list_item FOR EACH ROW EXECUTE FUNCTION public.hr_list_item_guard();
--> statement-breakpoint
-- A record's job title and department come from the right list (the foreign keys already keep the institution).
CREATE FUNCTION public.staff_member_lists() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM hr_list_item WHERE id = NEW.job_title_id AND kind <> 'job_title')
     OR EXISTS (SELECT 1 FROM hr_list_item WHERE id = NEW.department_id AND kind <> 'department') THEN
    RAISE EXCEPTION 'staff_member_wrong_list';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_member_lists BEFORE INSERT OR UPDATE OF job_title_id, department_id ON public.staff_member FOR EACH ROW EXECUTE FUNCTION public.staff_member_lists();
--> statement-breakpoint
CREATE FUNCTION public.staff_salary_allowance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM staff_salary s JOIN staff_member m ON m.id = s.staff_id
    JOIN hr_list_item i ON i.institution_id = m.institution_id AND i.kind = 'allowance'
    WHERE s.id = NEW.salary_id AND i.id = NEW.allowance_id
  ) THEN
    RAISE EXCEPTION 'staff_salary_wrong_list';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_salary_allowance_guard BEFORE INSERT OR UPDATE ON public.staff_salary_allowance FOR EACH ROW EXECUTE FUNCTION public.staff_salary_allowance_guard();
--> statement-breakpoint
CREATE TRIGGER audit_hr_list_item AFTER INSERT OR UPDATE OR DELETE ON public.hr_list_item FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_staff_salary AFTER INSERT OR UPDATE OR DELETE ON public.staff_salary FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_staff_salary_allowance AFTER INSERT OR UPDATE OR DELETE ON public.staff_salary_allowance FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_staff_file AFTER INSERT OR UPDATE OR DELETE ON public.staff_file FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_hr_setting AFTER INSERT OR UPDATE OR DELETE ON public.hr_setting FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.hr_list_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_salary ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_salary_allowance ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_file ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.hr_setting ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.hr_list_item, public.staff_salary, public.staff_salary_allowance, public.staff_file, public.hr_setting FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.hr_lists_for(uuid), public.institution_hr_lists(), public.hr_list_item_guard(), public.staff_member_lists(), public.staff_salary_allowance_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER institution_hr_lists AFTER INSERT ON public.institution FOR EACH ROW EXECUTE FUNCTION public.institution_hr_lists();
--> statement-breakpoint
SELECT public.hr_lists_for(id) FROM public.institution;
--> statement-breakpoint
-- Private, as `documents` is: no policies on storage.objects, so only the server reads or writes it. Staff photos stay
-- in `photos` beside the students'.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('staff-files', 'staff-files', false, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
