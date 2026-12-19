-- The person and the employment apart (stage 1, PR 5; ADR-049, ADR-051). `staff_member` stays as the person, with the
-- same ids; everything of one job moves to `staff_employment`, whose first row per person has the person's own id. So no
-- row of a salary, a leave or a finalized month changes what it points at: its column is only renamed.
-- Two records with one Emirates ID are two employments of one person, which only HR can say: it stops here.
DO $$
DECLARE
  n bigint;
BEGIN
  SELECT count(*) INTO n FROM (
    SELECT number FROM public.staff_file WHERE kind = 'emirates_id' AND number IS NOT NULL GROUP BY number HAVING count(*) > 1
  ) twice;
  IF n > 0 THEN
    RAISE EXCEPTION 's1_staff: % Emirates ID number(s) stand on two staff records. Nothing was changed.', n;
  END IF;
END $$;
--> statement-breakpoint
CREATE TABLE "staff_employment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"job_title_id" uuid,
	"department_id" uuid,
	"joined_on" date,
	"contract_type" "contract_type",
	"probation_ends" date,
	"contract_ends" date,
	"ministry_no" text,
	"last_day" date,
	"leaving_reason" "leaving_reason",
	CONSTRAINT "staff_employment_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "staff_employment_id_staff" UNIQUE("id","staff_id"),
	CONSTRAINT "staff_employment_complete" CHECK ("staff_employment"."joined_on" is null or ("staff_employment"."job_title_id" is not null and "staff_employment"."department_id" is not null)),
	CONSTRAINT "staff_employment_ministry_no" CHECK ("staff_employment"."ministry_no" ~ '^[0-9]{14}$'),
	CONSTRAINT "staff_employment_left" CHECK (("staff_employment"."last_day" is null) = ("staff_employment"."leaving_reason" is null)
        and ("staff_employment"."last_day" is null or ("staff_employment"."joined_on" is not null and "staff_employment"."last_day" >= "staff_employment"."joined_on")))
);--> statement-breakpoint
INSERT INTO public.staff_employment (id, staff_id, institution_id, is_active, job_title_id, department_id, joined_on,
  contract_type, probation_ends, contract_ends, ministry_no, last_day, leaving_reason)
SELECT id, id, institution_id, is_active, job_title_id, department_id, joined_on,
  contract_type, probation_ends, contract_ends, ministry_no, last_day, leaving_reason
FROM public.staff_member;--> statement-breakpoint
DROP TRIGGER staff_member_lists ON public.staff_member;--> statement-breakpoint
DROP FUNCTION public.staff_member_lists();--> statement-breakpoint
ALTER TABLE "appraisal" DROP CONSTRAINT "appraisal_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "salary_adjustment" DROP CONSTRAINT "salary_adjustment_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "salary_advance" DROP CONSTRAINT "salary_advance_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "salary_advance" DROP CONSTRAINT "salary_advance_item_id_book_item_id_fk";--> statement-breakpoint
ALTER TABLE "salary_advance_part" DROP CONSTRAINT "salary_advance_part_line_id_salary_line_id_fk";--> statement-breakpoint
ALTER TABLE "salary_advance_part" DROP CONSTRAINT "salary_advance_part_advance_id_salary_advance_id_fk";--> statement-breakpoint
ALTER TABLE "salary_line" DROP CONSTRAINT "salary_line_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "salary_line" DROP CONSTRAINT "salary_line_run_fk";--> statement-breakpoint
ALTER TABLE "salary_paid" DROP CONSTRAINT "salary_paid_run_id_salary_run_id_fk";--> statement-breakpoint
ALTER TABLE "salary_paid" DROP CONSTRAINT "salary_paid_bank_from_book_account_id_fk";--> statement-breakpoint
ALTER TABLE "salary_paid" DROP CONSTRAINT "salary_paid_hand_from_book_account_id_fk";--> statement-breakpoint
ALTER TABLE "salary_part" DROP CONSTRAINT "salary_part_line_id_salary_line_id_fk";--> statement-breakpoint
ALTER TABLE "salary_part" DROP CONSTRAINT "salary_part_leave_id_staff_leave_id_fk";--> statement-breakpoint
ALTER TABLE "salary_run" DROP CONSTRAINT "salary_run_item_id_book_item_id_fk";--> statement-breakpoint
ALTER TABLE "staff_expiry_mail" DROP CONSTRAINT "staff_expiry_mail_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "staff_leave" DROP CONSTRAINT "staff_leave_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "staff_member" DROP CONSTRAINT "staff_member_institution_id_institution_id_fk";--> statement-breakpoint
ALTER TABLE "staff_member" DROP CONSTRAINT "staff_member_job_title_fk";--> statement-breakpoint
ALTER TABLE "staff_member" DROP CONSTRAINT "staff_member_department_fk";--> statement-breakpoint
ALTER TABLE "staff_salary" DROP CONSTRAINT "staff_salary_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "staff_warning" DROP CONSTRAINT "staff_warning_staff_id_staff_member_id_fk";--> statement-breakpoint
ALTER TABLE "book_party" DROP CONSTRAINT "book_party_staff";--> statement-breakpoint
ALTER TABLE "salary_run" DROP CONSTRAINT "salary_run_id_month";--> statement-breakpoint
ALTER TABLE "staff_file" DROP CONSTRAINT "staff_file_staff_kind";--> statement-breakpoint
ALTER TABLE "staff_member" DROP CONSTRAINT "staff_member_id_institution";--> statement-breakpoint
ALTER TABLE "staff_member" DROP CONSTRAINT "staff_member_complete";--> statement-breakpoint
DROP INDEX "book_entry_pair";--> statement-breakpoint
-- What hangs on an employment names it: the same id, under its own name.
ALTER TABLE "appraisal" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "salary_adjustment" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "salary_advance" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "salary_line" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "staff_expiry_mail" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "staff_leave" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "staff_salary" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "staff_warning" RENAME COLUMN "staff_id" TO "employment_id";--> statement-breakpoint
ALTER TABLE "staff_expiry_mail" RENAME CONSTRAINT "staff_expiry_mail_staff_id_paper_ends_on_step_pk" TO "staff_expiry_mail_employment_id_paper_ends_on_step_pk";--> statement-breakpoint
ALTER TABLE "salary_advance" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "salary_advance_part" ADD COLUMN "employment_id" uuid;--> statement-breakpoint
ALTER TABLE "salary_line" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "salary_part" ADD COLUMN "employment_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_file" ADD COLUMN "employment_id" uuid;--> statement-breakpoint
-- A visa and a work permit are issued for one employer.
UPDATE public.staff_file SET employment_id = staff_id WHERE kind IN ('visa', 'work_permit');--> statement-breakpoint
-- The insert-only rows learn the institution and the employment of what they already name; nothing else of them changes.
ALTER TABLE public.salary_advance DISABLE TRIGGER salary_advance_guard;--> statement-breakpoint
ALTER TABLE public.salary_line DISABLE TRIGGER salary_line_no_change;--> statement-breakpoint
ALTER TABLE public.salary_part DISABLE TRIGGER salary_part_no_change;--> statement-breakpoint
ALTER TABLE public.salary_advance_part DISABLE TRIGGER salary_advance_part_no_change;--> statement-breakpoint
ALTER TABLE public.salary_paid DISABLE TRIGGER salary_paid_no_change;--> statement-breakpoint
ALTER TABLE public.book_entry DISABLE TRIGGER book_entry_no_change;--> statement-breakpoint
UPDATE public.salary_advance a SET institution_id = e.institution_id
FROM public.staff_employment e WHERE e.id = a.employment_id;--> statement-breakpoint
UPDATE public.salary_line l SET institution_id = e.institution_id
FROM public.staff_employment e WHERE e.id = l.employment_id;--> statement-breakpoint
UPDATE public.salary_part p SET employment_id = l.employment_id
FROM public.salary_line l WHERE l.id = p.line_id;--> statement-breakpoint
UPDATE public.salary_advance_part p SET employment_id = l.employment_id
FROM public.salary_line l WHERE l.id = p.line_id;--> statement-breakpoint
UPDATE public.salary_paid p SET institution_id = r.institution_id
FROM public.salary_run r WHERE r.id = p.run_id;--> statement-breakpoint
-- The two halves of an entry between the institutions name one of them, by key (DR-58).
UPDATE public.book_entry e SET pair_id = first.id
FROM (SELECT DISTINCT ON (pair_id) pair_id, id FROM public.book_entry WHERE pair_id IS NOT NULL ORDER BY pair_id, created_at, id) first
WHERE first.pair_id = e.pair_id;--> statement-breakpoint
ALTER TABLE public.salary_advance ENABLE TRIGGER salary_advance_guard;--> statement-breakpoint
ALTER TABLE public.salary_line ENABLE TRIGGER salary_line_no_change;--> statement-breakpoint
ALTER TABLE public.salary_part ENABLE TRIGGER salary_part_no_change;--> statement-breakpoint
ALTER TABLE public.salary_advance_part ENABLE TRIGGER salary_advance_part_no_change;--> statement-breakpoint
ALTER TABLE public.salary_paid ENABLE TRIGGER salary_paid_no_change;--> statement-breakpoint
ALTER TABLE public.book_entry ENABLE TRIGGER book_entry_no_change;--> statement-breakpoint
ALTER TABLE "salary_advance" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_advance_part" ALTER COLUMN "employment_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_line" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_paid" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_part" ALTER COLUMN "employment_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "institution_id";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "is_active";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "job_title_id";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "department_id";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "joined_on";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "contract_type";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "probation_ends";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "contract_ends";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "ministry_no";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "last_day";--> statement-breakpoint
ALTER TABLE "staff_member" DROP COLUMN "leaving_reason";--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_pair" UNIQUE("pair_id","institution_id");--> statement-breakpoint
ALTER TABLE "book_item" ADD CONSTRAINT "book_item_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "salary_advance" ADD CONSTRAINT "salary_advance_id_employment" UNIQUE("id","employment_id");--> statement-breakpoint
ALTER TABLE "salary_line" ADD CONSTRAINT "salary_line_id_employment" UNIQUE("id","employment_id");--> statement-breakpoint
ALTER TABLE "salary_run" ADD CONSTRAINT "salary_run_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "salary_run" ADD CONSTRAINT "salary_run_id_month" UNIQUE("id","month","institution_id");--> statement-breakpoint
ALTER TABLE "staff_file" ADD CONSTRAINT "staff_file_staff_kind" UNIQUE NULLS NOT DISTINCT("staff_id","kind","employment_id");--> statement-breakpoint
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_id_employment" UNIQUE("id","employment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "book_party_staff" ON "book_party" USING btree ("institution_id","staff_id") WHERE "book_party"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX "staff_file_emirates_id" ON "staff_file" USING btree ("number") WHERE "staff_file"."kind" = 'emirates_id';--> statement-breakpoint
ALTER TABLE "staff_employment" ADD CONSTRAINT "staff_employment_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_employment" ADD CONSTRAINT "staff_employment_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_employment" ADD CONSTRAINT "staff_employment_job_title_fk" FOREIGN KEY ("job_title_id","institution_id") REFERENCES "public"."hr_list_item"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_employment" ADD CONSTRAINT "staff_employment_department_fk" FOREIGN KEY ("department_id","institution_id") REFERENCES "public"."hr_list_item"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_pair_id_book_entry_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."book_entry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appraisal" ADD CONSTRAINT "appraisal_employment_id_staff_employment_id_fk" FOREIGN KEY ("employment_id") REFERENCES "public"."staff_employment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_adjustment" ADD CONSTRAINT "salary_adjustment_employment_id_staff_employment_id_fk" FOREIGN KEY ("employment_id") REFERENCES "public"."staff_employment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD CONSTRAINT "salary_advance_employment_fk" FOREIGN KEY ("employment_id","institution_id") REFERENCES "public"."staff_employment"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD CONSTRAINT "salary_advance_item_fk" FOREIGN KEY ("item_id","institution_id") REFERENCES "public"."book_item"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance_part" ADD CONSTRAINT "salary_advance_part_line_fk" FOREIGN KEY ("line_id","employment_id") REFERENCES "public"."salary_line"("id","employment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance_part" ADD CONSTRAINT "salary_advance_part_advance_fk" FOREIGN KEY ("advance_id","employment_id") REFERENCES "public"."salary_advance"("id","employment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_line" ADD CONSTRAINT "salary_line_employment_fk" FOREIGN KEY ("employment_id","institution_id") REFERENCES "public"."staff_employment"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_line" ADD CONSTRAINT "salary_line_run_fk" FOREIGN KEY ("run_id","month","institution_id") REFERENCES "public"."salary_run"("id","month","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_run_fk" FOREIGN KEY ("run_id","institution_id") REFERENCES "public"."salary_run"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_bank_from_fk" FOREIGN KEY ("bank_from","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_hand_from_fk" FOREIGN KEY ("hand_from","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_part" ADD CONSTRAINT "salary_part_line_fk" FOREIGN KEY ("line_id","employment_id") REFERENCES "public"."salary_line"("id","employment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_part" ADD CONSTRAINT "salary_part_leave_fk" FOREIGN KEY ("leave_id","employment_id") REFERENCES "public"."staff_leave"("id","employment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_run" ADD CONSTRAINT "salary_run_item_fk" FOREIGN KEY ("item_id","institution_id") REFERENCES "public"."book_item"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_expiry_mail" ADD CONSTRAINT "staff_expiry_mail_employment_id_staff_employment_id_fk" FOREIGN KEY ("employment_id") REFERENCES "public"."staff_employment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_file" ADD CONSTRAINT "staff_file_employment_fk" FOREIGN KEY ("employment_id","staff_id") REFERENCES "public"."staff_employment"("id","staff_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_employment_id_staff_employment_id_fk" FOREIGN KEY ("employment_id") REFERENCES "public"."staff_employment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_salary" ADD CONSTRAINT "staff_salary_employment_id_staff_employment_id_fk" FOREIGN KEY ("employment_id") REFERENCES "public"."staff_employment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_warning" ADD CONSTRAINT "staff_warning_employment_id_staff_employment_id_fk" FOREIGN KEY ("employment_id") REFERENCES "public"."staff_employment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_file" ADD CONSTRAINT "staff_file_of" CHECK (("staff_file"."kind" in ('visa', 'work_permit')) = ("staff_file"."employment_id" is not null));--> statement-breakpoint
ALTER TABLE "staff_member" ADD CONSTRAINT "staff_member_complete" CHECK (num_nonnulls("staff_member"."dob", "staff_member"."gender", nullif(trim("staff_member"."nationality"), ''), nullif(trim("staff_member"."mobile"), ''),
        nullif(trim("staff_member"."emergency_mobile"), ''), nullif(trim("staff_member"."bank"), ''), "staff_member"."iban") in (0, 7));--> statement-breakpoint
-- Hand-written (drizzle has no exclusion constraint): one employer at a time, at either institution. A class teacher's
-- bare name has no dates, so it is no employment yet. btree_gist is s1_years'.
ALTER TABLE public.staff_employment ADD CONSTRAINT staff_employment_one
  EXCLUDE USING gist (staff_id WITH =, daterange(joined_on, last_day, '[]') WITH &&) WHERE (joined_on IS NOT NULL);--> statement-breakpoint
-- An employment stays its person's and its institution's: a move is a new one (ADR-049). Its job title and department
-- come from the right list, and whoever is employed has every detail of a staff record.
CREATE FUNCTION public.staff_employment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND (NEW.id, NEW.staff_id, NEW.institution_id) IS DISTINCT FROM (OLD.id, OLD.staff_id, OLD.institution_id) THEN
    RAISE EXCEPTION 'staff_employment_fixed';
  END IF;
  IF EXISTS (SELECT 1 FROM hr_list_item WHERE id = NEW.job_title_id AND kind <> 'job_title')
     OR EXISTS (SELECT 1 FROM hr_list_item WHERE id = NEW.department_id AND kind <> 'department') THEN
    RAISE EXCEPTION 'staff_employment_wrong_list';
  END IF;
  IF NEW.joined_on IS NOT NULL AND NOT EXISTS (SELECT 1 FROM staff_member WHERE id = NEW.staff_id AND iban IS NOT NULL) THEN
    RAISE EXCEPTION 'staff_member_incomplete';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_employment_guard BEFORE INSERT OR UPDATE ON public.staff_employment FOR EACH ROW EXECUTE FUNCTION public.staff_employment_guard();
--> statement-breakpoint
-- staff_member_complete lets a person have all of the details or none; whoever is or was employed keeps them all.
CREATE FUNCTION public.staff_member_kept() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.iban IS NULL AND EXISTS (SELECT 1 FROM staff_employment WHERE staff_id = NEW.id AND joined_on IS NOT NULL) THEN
    RAISE EXCEPTION 'staff_member_incomplete';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_member_kept BEFORE UPDATE ON public.staff_member FOR EACH ROW EXECUTE FUNCTION public.staff_member_kept();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.staff_salary_allowance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM staff_salary s JOIN staff_employment e ON e.id = s.employment_id
    JOIN hr_list_item i ON i.institution_id = e.institution_id AND i.kind = 'allowance'
    WHERE s.id = NEW.salary_id AND i.id = NEW.allowance_id
  ) THEN
    RAISE EXCEPTION 'staff_salary_wrong_list';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- What a finalized month closes, now per employment: the months of an earlier one never count for the next.
DROP FUNCTION public.salary_finalized(uuid, date);
--> statement-breakpoint
CREATE FUNCTION public.salary_finalized(p_employment uuid, p_month date) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM salary_line WHERE employment_id = p_employment AND month >= p_month)
      OR EXISTS (SELECT 1 FROM salary_run r JOIN staff_employment e ON e.institution_id = r.institution_id
                 WHERE e.id = p_employment AND r.kind = 'month' AND r.month >= p_month
                   -- whoever left by the end of that month is not in it: their last salary is a run of its own
                   AND (e.last_day IS NULL OR e.last_day >= r.month + interval '1 month'))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.salary_adjustment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'salary_adjustment_fixed'; END IF;
  IF TG_OP = 'INSERT' AND public.salary_finalized(NEW.employment_id, NEW.month)
     OR TG_OP = 'DELETE' AND public.salary_finalized(OLD.employment_id, OLD.month) THEN
    RAISE EXCEPTION 'salary_month_finalized';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.staff_salary_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM salary_line WHERE employment_id = NEW.employment_id AND month >= NEW.from_month)
     OR TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM salary_line WHERE employment_id = OLD.employment_id AND month >= OLD.from_month) THEN
    RAISE EXCEPTION 'salary_month_finalized';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.staff_salary_allowance_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM staff_salary s JOIN salary_line l ON l.employment_id = s.employment_id AND l.month >= s.from_month
             WHERE s.id = COALESCE(NEW.salary_id, OLD.salary_id)) THEN
    RAISE EXCEPTION 'salary_month_finalized';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.salary_advance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.paid_on IS NOT NULL
     OR TG_OP = 'UPDATE' AND (NEW.employment_id, NEW.institution_id, NEW.fils, NEW.months, NEW.first_month, NEW.added_on)
        IS DISTINCT FROM (OLD.employment_id, OLD.institution_id, OLD.fils, OLD.months, OLD.first_month, OLD.added_on) THEN
    RAISE EXCEPTION 'salary_advance_fixed';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_staff_employment AFTER INSERT OR UPDATE OR DELETE ON public.staff_employment FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER staff_employment_no_truncate BEFORE TRUNCATE ON public.staff_employment FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
ALTER TABLE public.staff_employment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.staff_employment FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.staff_employment_guard(), public.staff_member_kept(), public.salary_finalized(uuid, date) FROM PUBLIC, anon, authenticated;
