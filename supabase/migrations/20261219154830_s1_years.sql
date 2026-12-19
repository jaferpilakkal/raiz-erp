-- Each institution has its own academic years (stage 1, PR 2; ADR-048, DR-79). The shared years become one row per
-- institution, fees and divisions move to their own institution's, and a row can no longer name the other's year.
-- Nothing below carries a form, a child or money: with any there it stops here, and nothing has changed.
DO $$
DECLARE
  t text;
  n bigint;
  found text[] := '{}';
BEGIN
  FOREACH t IN ARRAY ARRAY['application', 'fee_plan', 'enrolment', 'number_counter', 'payment', 'refund'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n > 0 THEN found := found || format('%s %s', n, t); END IF;
  END LOOP;
  IF cardinality(found) > 0 THEN
    RAISE EXCEPTION 's1_years carries no forms, children or money, and found %. Nothing was changed.', array_to_string(found, ', ');
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "academic_year" DROP CONSTRAINT "academic_year_label_unique";--> statement-breakpoint
ALTER TABLE "division" DROP CONSTRAINT "division_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "fee_type" DROP CONSTRAINT "fee_type_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "transport_rate" DROP CONSTRAINT "transport_rate_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "tuition_rate" DROP CONSTRAINT "tuition_rate_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "application" DROP CONSTRAINT "application_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "enrolment" DROP CONSTRAINT "enrolment_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "fee_plan" DROP CONSTRAINT "fee_plan_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "number_counter" DROP CONSTRAINT "number_counter_academic_year_id_academic_year_id_fk";--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "open_on_form" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- The rows that are there become Raiz Learning Centre's; the year forms were taken for stays open on the form.
UPDATE public.academic_year SET institution_id = '22222222-2222-4222-8222-222222222222', open_on_form = is_current;--> statement-breakpoint
DROP INDEX "academic_year_one_current";--> statement-breakpoint
ALTER TABLE "academic_year" DROP COLUMN "is_current";--> statement-breakpoint
-- Every other institution gets its own copy of each (2027–2028's has a fixed id, which the tests name).
INSERT INTO public.academic_year (id, institution_id, label, start_date, end_date, open_on_form)
SELECT CASE
         WHEN y.id = '33333333-3333-4333-8333-333333333333' AND i.id = '11111111-1111-4111-8111-111111111111'
           THEN '33333333-3333-4333-8333-333333333334'::uuid
         ELSE gen_random_uuid()
       END, i.id, y.label, y.start_date, y.end_date, y.open_on_form
FROM public.academic_year y
CROSS JOIN public.institution i
WHERE i.id <> y.institution_id;--> statement-breakpoint
UPDATE public.fee_type r SET academic_year_id = mine.id
FROM public.academic_year was, public.academic_year mine
WHERE was.id = r.academic_year_id AND mine.label = was.label AND mine.institution_id = r.institution_id
  AND mine.id <> was.id;--> statement-breakpoint
UPDATE public.tuition_rate r SET academic_year_id = mine.id
FROM public.academic_year was, public.academic_year mine
WHERE was.id = r.academic_year_id AND mine.label = was.label AND mine.institution_id = r.institution_id
  AND mine.id <> was.id;--> statement-breakpoint
UPDATE public.transport_rate r SET academic_year_id = mine.id
FROM public.academic_year was, public.academic_year mine
WHERE was.id = r.academic_year_id AND mine.label = was.label AND mine.institution_id = r.institution_id
  AND mine.id <> was.id;--> statement-breakpoint
UPDATE public.division r SET academic_year_id = mine.id
FROM public.academic_year was, public.academic_year mine
WHERE was.id = r.academic_year_id AND mine.label = was.label AND mine.institution_id = r.institution_id
  AND mine.id <> was.id;--> statement-breakpoint
-- The year before the system (its children are in the sheet), where an institution has none of that name: dates only.
INSERT INTO public.academic_year (institution_id, label, start_date, end_date)
SELECT i.id, '2026-2027', '2026-04-01', '2027-03-31'
FROM public.institution i
WHERE NOT EXISTS (
  SELECT 1 FROM public.academic_year y WHERE y.institution_id = i.id AND y.label = '2026-2027'
);--> statement-breakpoint
ALTER TABLE "academic_year" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_institution_label" UNIQUE("institution_id","label");--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_dates" CHECK ("academic_year"."start_date" < "academic_year"."end_date");--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate" ADD CONSTRAINT "transport_rate_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tuition_rate" ADD CONSTRAINT "tuition_rate_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_counter" ADD CONSTRAINT "number_counter_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Hand-written (drizzle has no exclusion constraint): one institution's years never overlap. Checked when the save
-- ends, so several years can move at once.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;--> statement-breakpoint
ALTER TABLE public.academic_year ADD CONSTRAINT academic_year_no_overlap
  EXCLUDE USING gist (institution_id WITH =, daterange(start_date, end_date, '[]') WITH &&)
  DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
-- The days an enrolment covers: its year, up to the leaving day once the child is withdrawn.
CREATE FUNCTION public.enrolment_days(status public.enrolment_status, left_on date, year_start date, year_end date)
RETURNS daterange LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN status <> 'withdrawn' THEN daterange(year_start, year_end, '[]')
    WHEN left_on < year_start THEN 'empty'::daterange
    ELSE daterange(year_start, least(year_end, left_on), '[]')
  END
$$;--> statement-breakpoint
-- A child's enrolments never overlap, at one institution or two: nobody is billed twice for the same months.
CREATE FUNCTION public.enrolment_no_overlap() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- A year's days move alone: while they do, no other year's move and no child is placed, at any institution. The
  -- check below starts once the lock is there, so it reads what the others have saved.
  IF TG_TABLE_NAME = 'academic_year' THEN
    PERFORM pg_advisory_xact_lock(hashtext('enrolment_days'));
  ELSE
    PERFORM pg_advisory_xact_lock_shared(hashtext('enrolment_days'));
    PERFORM 1 FROM student WHERE id = NEW.student_id FOR NO KEY UPDATE; -- one at a time for each child
  END IF;
  IF EXISTS (
    SELECT 1
    FROM enrolment a
    JOIN academic_year ay ON ay.id = a.academic_year_id
    JOIN enrolment b ON b.student_id = a.student_id AND b.id <> a.id
    JOIN academic_year bu ON bu.id = b.academic_year_id
    WHERE CASE WHEN TG_TABLE_NAME = 'enrolment' THEN a.id = NEW.id ELSE a.academic_year_id = NEW.id END
      AND enrolment_days(a.status, a.status_effective_date, ay.start_date, ay.end_date)
       && enrolment_days(b.status, b.status_effective_date, bu.start_date, bu.end_date)
  ) THEN
    RAISE EXCEPTION 'A child is in two years at once' USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'enrolment_no_overlap';
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.enrolment_days(public.enrolment_status, date, date, date) FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.enrolment_no_overlap() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER enrolment_no_overlap_new AFTER INSERT ON public.enrolment
  FOR EACH ROW EXECUTE FUNCTION public.enrolment_no_overlap();--> statement-breakpoint
-- Only a change that can add days: allocating a division takes no lock on the child.
CREATE TRIGGER enrolment_no_overlap_moved AFTER UPDATE ON public.enrolment
  FOR EACH ROW WHEN (
    OLD.student_id <> NEW.student_id OR OLD.academic_year_id <> NEW.academic_year_id
    OR (OLD.status = 'withdrawn'
        AND (OLD.status, OLD.status_effective_date) IS DISTINCT FROM (NEW.status, NEW.status_effective_date))
  ) EXECUTE FUNCTION public.enrolment_no_overlap();--> statement-breakpoint
CREATE CONSTRAINT TRIGGER academic_year_enrolments AFTER UPDATE ON public.academic_year
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN ((OLD.start_date, OLD.end_date) IS DISTINCT FROM (NEW.start_date, NEW.end_date))
  EXECUTE FUNCTION public.enrolment_no_overlap();
