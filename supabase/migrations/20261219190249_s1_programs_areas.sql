-- Each institution has its own programs, grades and transport areas (stage 1, PR 4; ADR-048, DR-78), and a fee or a
-- class can no longer name the other's (DR-20). A program or an area both use becomes one for each, with its fees,
-- prices and divisions moved to its own institution's.
-- Nothing below carries a form or a child: with any there it stops here, and nothing has changed.
DO $$
DECLARE
  t text;
  n bigint;
  found text[] := '{}';
BEGIN
  FOREACH t IN ARRAY ARRAY['application', 'student', 'fee_plan', 'enrolment'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n > 0 THEN found := found || format('%s %s', n, t); END IF;
  END LOOP;
  IF cardinality(found) > 0 THEN
    RAISE EXCEPTION 's1_programs_areas carries no forms or children, and found %. Nothing was changed.', array_to_string(found, ', ');
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "area" DROP CONSTRAINT "area_name_unique";--> statement-breakpoint
ALTER TABLE "program" DROP CONSTRAINT "program_name_unique";--> statement-breakpoint
ALTER TABLE "division" DROP CONSTRAINT "division_institution_program_fk";--> statement-breakpoint
ALTER TABLE "division" DROP CONSTRAINT "division_grade_program_fk";--> statement-breakpoint
ALTER TABLE "grade" DROP CONSTRAINT "grade_program_id_program_id_fk";--> statement-breakpoint
ALTER TABLE "transport_rate" DROP CONSTRAINT "transport_rate_area_id_area_id_fk";--> statement-breakpoint
ALTER TABLE "tuition_rate" DROP CONSTRAINT "tuition_rate_institution_program_fk";--> statement-breakpoint
ALTER TABLE "tuition_rate" DROP CONSTRAINT "tuition_rate_grade_program_fk";--> statement-breakpoint
ALTER TABLE "application" DROP CONSTRAINT "application_area_id_area_id_fk";--> statement-breakpoint
ALTER TABLE "application" DROP CONSTRAINT "application_fee_plan_id_fee_plan_id_fk";--> statement-breakpoint
ALTER TABLE "application" DROP CONSTRAINT "application_institution_program_fk";--> statement-breakpoint
ALTER TABLE "application" DROP CONSTRAINT "application_grade_program_fk";--> statement-breakpoint
ALTER TABLE "enrolment" DROP CONSTRAINT "enrolment_application_id_application_id_fk";--> statement-breakpoint
ALTER TABLE "enrolment" DROP CONSTRAINT "enrolment_institution_program_fk";--> statement-breakpoint
ALTER TABLE "enrolment" DROP CONSTRAINT "enrolment_grade_program_fk";--> statement-breakpoint
ALTER TABLE "enrolment" DROP CONSTRAINT "enrolment_fee_plan_fk";--> statement-breakpoint
ALTER TABLE "fee_plan" DROP CONSTRAINT "fee_plan_grade_id_grade_id_fk";--> statement-breakpoint
ALTER TABLE "grade" DROP CONSTRAINT "grade_id_program";--> statement-breakpoint
ALTER TABLE "area" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "grade" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "program" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "tone" text DEFAULT 'purple' NOT NULL;--> statement-breakpoint
-- the colours the two have had by their names (ADR-044)
UPDATE public.institution SET tone = 'green' WHERE name LIKE 'Raiz Global%';--> statement-breakpoint
-- A program stays with the institution that runs it (the main one, when both do or nobody does).
UPDATE public.program p SET institution_id = (
  SELECT i.id FROM public.institution i
  LEFT JOIN public.institution_program ip ON ip.institution_id = i.id AND ip.program_id = p.id
  ORDER BY (ip.program_id IS NULL), i.is_main DESC, i.short_code LIMIT 1
);--> statement-breakpoint
UPDATE public.grade g SET institution_id = p.institution_id FROM public.program p WHERE p.id = g.program_id;--> statement-breakpoint
-- Every other institution that runs it gets its own copy with the same grades, and its fees and divisions move there.
DO $$
DECLARE
  l record;
  g record;
  own_program uuid;
  own_grade uuid;
BEGIN
  FOR l IN
    SELECT ip.institution_id, p.id AS program_id, p.name, p.is_active
    FROM public.institution_program ip JOIN public.program p ON p.id = ip.program_id
    WHERE ip.institution_id <> p.institution_id
  LOOP
    INSERT INTO public.program (institution_id, name, is_active) VALUES (l.institution_id, l.name, l.is_active)
    RETURNING id INTO own_program;
    FOR g IN SELECT * FROM public.grade WHERE program_id = l.program_id LOOP
      INSERT INTO public.grade (institution_id, program_id, name, sequence, is_active)
      VALUES (l.institution_id, own_program, g.name, g.sequence, g.is_active)
      RETURNING id INTO own_grade;
      UPDATE public.tuition_rate SET program_id = own_program, grade_id = own_grade
      WHERE institution_id = l.institution_id AND grade_id = g.id;
      UPDATE public.division SET program_id = own_program, grade_id = own_grade
      WHERE institution_id = l.institution_id AND grade_id = g.id;
      UPDATE public.fee_type_amount a SET grade_id = own_grade
      FROM public.fee_type t
      WHERE t.id = a.fee_type_id AND t.institution_id = l.institution_id AND a.grade_id = g.id;
    END LOOP;
  END LOOP;
END $$;
--> statement-breakpoint
-- An area stays with an institution that prices it (Raiz Learning Centre, whose list it was, when both do); the other
-- gets its own copy, and its prices move there.
UPDATE public.area a SET institution_id = (
  SELECT i.id FROM public.institution i
  ORDER BY (NOT EXISTS (SELECT 1 FROM public.transport_rate r WHERE r.institution_id = i.id AND r.area_id = a.id)),
    i.is_main DESC, i.short_code LIMIT 1
);--> statement-breakpoint
INSERT INTO public.area (institution_id, name, is_active)
SELECT DISTINCT r.institution_id, a.name, a.is_active
FROM public.transport_rate r JOIN public.area a ON a.id = r.area_id
WHERE r.institution_id <> a.institution_id;--> statement-breakpoint
UPDATE public.transport_rate r SET area_id = mine.id
FROM public.area was, public.area mine
WHERE was.id = r.area_id AND mine.name = was.name AND mine.institution_id = r.institution_id AND mine.id <> was.id;--> statement-breakpoint
-- The keys below refuse any other row left naming the wrong institution; a fee type's amounts have no key, so here.
DO $$
DECLARE
  n bigint;
BEGIN
  SELECT count(*) INTO n
  FROM public.fee_type_amount a
  JOIN public.fee_type t ON t.id = a.fee_type_id
  JOIN public.grade g ON g.id = a.grade_id
  WHERE g.institution_id <> t.institution_id;
  IF n > 0 THEN
    RAISE EXCEPTION 's1_programs_areas found % amounts of a fee type for a grade its institution does not run. Nothing was changed.', n;
  END IF;
END $$;
--> statement-breakpoint
DROP TABLE "institution_program";--> statement-breakpoint
ALTER TABLE "area" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "grade" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "program" ALTER COLUMN "institution_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "institution" ADD CONSTRAINT "institution_tone" CHECK ("institution"."tone" in ('green', 'purple'));--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_institution_name" UNIQUE("institution_id","name");--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "grade" ADD CONSTRAINT "grade_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "grade" ADD CONSTRAINT "grade_id_program_institution" UNIQUE("id","program_id","institution_id");--> statement-breakpoint
ALTER TABLE "area" ADD CONSTRAINT "area_institution_name" UNIQUE("institution_id","name");--> statement-breakpoint
ALTER TABLE "area" ADD CONSTRAINT "area_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_id_institution_year" UNIQUE("id","institution_id","academic_year_id");--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_id_institution_year_grade" UNIQUE("id","institution_id","academic_year_id","grade_id");--> statement-breakpoint
ALTER TABLE "area" ADD CONSTRAINT "area_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade" ADD CONSTRAINT "grade_program_fk" FOREIGN KEY ("program_id","institution_id") REFERENCES "public"."program"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_grade_fk" FOREIGN KEY ("grade_id","program_id","institution_id") REFERENCES "public"."grade"("id","program_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_rate" ADD CONSTRAINT "transport_rate_area_fk" FOREIGN KEY ("area_id","institution_id") REFERENCES "public"."area"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tuition_rate" ADD CONSTRAINT "tuition_rate_grade_fk" FOREIGN KEY ("grade_id","program_id","institution_id") REFERENCES "public"."grade"("id","program_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_grade_fk" FOREIGN KEY ("grade_id","program_id","institution_id") REFERENCES "public"."grade"("id","program_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_area_fk" FOREIGN KEY ("area_id","institution_id") REFERENCES "public"."area"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_fee_plan_fk" FOREIGN KEY ("fee_plan_id","institution_id","academic_year_id") REFERENCES "public"."fee_plan"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_grade_fk" FOREIGN KEY ("grade_id","institution_id") REFERENCES "public"."grade"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_grade_fk" FOREIGN KEY ("grade_id","program_id","institution_id") REFERENCES "public"."grade"("id","program_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_application_fk" FOREIGN KEY ("application_id","institution_id","academic_year_id") REFERENCES "public"."application"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Hand-written (drizzle has no deferred key): a grade correction moves the plan and the enrolment, so the two are
-- compared when the save ends.
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_fee_plan_fk" FOREIGN KEY ("fee_plan_id","institution_id","academic_year_id","grade_id") REFERENCES "public"."fee_plan"("id","institution_id","academic_year_id","grade_id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
-- What a key cannot say, since the row names no institution itself: a plan's line takes a fee type of the plan's own
-- institution and year and an area of its institution, and a fee type's amount a grade of its institution.
CREATE FUNCTION public.fee_scope() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME = 'fee_type_amount' THEN
    IF NOT EXISTS (
      SELECT 1 FROM fee_type t JOIN grade g ON g.institution_id = t.institution_id
      WHERE t.id = NEW.fee_type_id AND g.id = NEW.grade_id
    ) THEN
      RAISE EXCEPTION 'This grade is another institution''s' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'fee_type_amount_scope';
    END IF;
    RETURN NULL;
  END IF;
  IF NEW.fee_type_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM fee_plan p
    JOIN fee_type t ON t.institution_id = p.institution_id AND t.academic_year_id = p.academic_year_id
    WHERE p.id = NEW.fee_plan_id AND t.id = NEW.fee_type_id
  ) THEN
    RAISE EXCEPTION 'This fee type is another institution''s or year''s' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'fee_plan_line_fee_type_scope';
  END IF;
  IF NEW.area_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM fee_plan p JOIN area a ON a.institution_id = p.institution_id
    WHERE p.id = NEW.fee_plan_id AND a.id = NEW.area_id
  ) THEN
    RAISE EXCEPTION 'This area is another institution''s' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'fee_plan_line_area_scope';
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.fee_scope() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER fee_plan_line_scope AFTER INSERT OR UPDATE OF fee_plan_id, fee_type_id, area_id ON public.fee_plan_line
  FOR EACH ROW EXECUTE FUNCTION public.fee_scope();--> statement-breakpoint
CREATE TRIGGER fee_type_amount_scope AFTER INSERT OR UPDATE OF fee_type_id, grade_id ON public.fee_type_amount
  FOR EACH ROW EXECUTE FUNCTION public.fee_scope();
