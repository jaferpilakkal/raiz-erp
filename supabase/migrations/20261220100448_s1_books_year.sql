ALTER TABLE "books" ADD COLUMN "year_month" smallint DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_year_month" CHECK ("books"."year_month" between 1 and 12);
--> statement-breakpoint
-- The books' first row stays as it is but for the month its financial year starts in.
CREATE FUNCTION public.books_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - 'year_month' = to_jsonb(OLD) - 'year_month' THEN RETURN NEW; END IF;
  RAISE EXCEPTION '% rows are kept: a correction is a new row', TG_TABLE_NAME;
END $$;
--> statement-breakpoint
DROP TRIGGER books_no_change ON public.books;
--> statement-breakpoint
CREATE TRIGGER books_no_change BEFORE UPDATE OR DELETE ON public.books FOR EACH ROW EXECUTE FUNCTION public.books_guard();
--> statement-breakpoint
-- Books started after a month was finalized take it in (DR-14): the run then learns its Salaries to pay, once.
CREATE FUNCTION public.salary_run_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.item_id IS NULL AND to_jsonb(NEW) - 'item_id' = to_jsonb(OLD) - 'item_id' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% rows are kept: a correction is a new row', TG_TABLE_NAME;
END $$;
--> statement-breakpoint
DROP TRIGGER salary_run_no_change ON public.salary_run;
--> statement-breakpoint
CREATE TRIGGER salary_run_no_change BEFORE UPDATE OR DELETE ON public.salary_run FOR EACH ROW EXECUTE FUNCTION public.salary_run_guard();
--> statement-breakpoint
-- An advance paid out is fixed, but for the debt it is tied to in the books: the opening list names it when it is saved
-- (DR-65), and again when it is saved again.
CREATE OR REPLACE FUNCTION public.salary_advance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.paid_on IS NOT NULL AND NEW.item_id IS NOT NULL
     AND to_jsonb(NEW) - 'item_id' = to_jsonb(OLD) - 'item_id' THEN
    RETURN NEW;
  END IF;
  IF OLD.paid_on IS NOT NULL
     OR TG_OP = 'UPDATE' AND (NEW.employment_id, NEW.institution_id, NEW.fils, NEW.months, NEW.first_month, NEW.added_on)
        IS DISTINCT FROM (OLD.employment_id, OLD.institution_id, OLD.fils, OLD.months, OLD.first_month, OLD.added_on) THEN
    RAISE EXCEPTION 'salary_advance_fixed';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.books_guard(), public.salary_run_guard() FROM PUBLIC, anon, authenticated;
