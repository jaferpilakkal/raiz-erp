-- Stage 2, PR 1: classes follow the role (decisions 4, 5 and 15). A teacher holds one class a year at an institution,
-- a class has a "since", and a division is removed, never deleted. Only this migration's own UPDATEs of `division`.
ALTER TABLE "division" DROP CONSTRAINT "division_inst_year_grade_name";--> statement-breakpoint
ALTER TABLE "division" ADD COLUMN "class_teacher_since" date;--> statement-breakpoint
ALTER TABLE "division" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "division" ADD COLUMN "removed_by" uuid;--> statement-breakpoint
-- Hand-written from here. Today's class teachers are "since" their year's first day.
UPDATE public.division d SET class_teacher_since = y.start_date
FROM public.academic_year y WHERE y.id = d.academic_year_id AND d.class_teacher_id IS NOT NULL;
--> statement-breakpoint
-- Decision 15: a class of a year that has not ended whose teacher does not hold the Teacher role there is freed.
-- A person with no login (user_id empty) holds no role. Past years' classes stay as they are.
DO $$
DECLARE
  freed bigint;
BEGIN
  WITH gone AS (
    UPDATE public.division d SET class_teacher_id = NULL, class_teacher_since = NULL
    FROM public.academic_year y
    WHERE y.id = d.academic_year_id AND d.class_teacher_id IS NOT NULL
      AND y.end_date >= (now() AT TIME ZONE 'Asia/Dubai')::date
      AND NOT EXISTS (
        SELECT 1 FROM public.staff_member m JOIN public.staff_access a ON a.user_id = m.user_id
        WHERE m.id = d.class_teacher_id AND a.institution_id = d.institution_id AND a.role = 'teacher')
    RETURNING d.id
  )
  SELECT count(*) INTO freed FROM gone;
  RAISE NOTICE 's2_classes freed % classes whose teacher does not hold the Teacher role there', freed;
END $$;
--> statement-breakpoint
-- Then it stops, with the count, if one teacher still holds two classes in one year at one place. The file is one
-- transaction, so a stop leaves nothing changed; the classes just freed are not counted (a name typed in Masters held
-- them, and they are free now).
DO $$
DECLARE
  n bigint;
BEGIN
  SELECT count(*) INTO n FROM (
    SELECT 1 FROM division
    WHERE class_teacher_id IS NOT NULL
    GROUP BY class_teacher_id, institution_id, academic_year_id
    HAVING count(*) > 1
  ) t;
  IF n > 0 THEN
    RAISE EXCEPTION 's2_classes found % teachers with two or more classes in one year at one institution. Nothing was changed.', n;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX "division_inst_year_grade_name" ON "division" USING btree ("institution_id","academic_year_id","grade_id","name") WHERE "division"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "division_teacher_year" ON "division" USING btree ("class_teacher_id","institution_id","academic_year_id") WHERE "division"."class_teacher_id" is not null and "division"."removed_at" is null;--> statement-breakpoint
ALTER TABLE "division" ADD CONSTRAINT "division_teacher_since" CHECK (("division"."class_teacher_id" is null) = ("division"."class_teacher_since" is null));--> statement-breakpoint
-- A division is removed, not deleted (decision 5).
CREATE TRIGGER division_no_delete BEFORE DELETE ON public.division FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER division_no_truncate BEFORE TRUNCATE ON public.division FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
