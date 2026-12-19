-- Terms and billed months are the year's own (stage 1, PR 3; ADR-050). A month was its place in the ten billed months
-- (bit 0 = April, bit 3 = September); it is now its calendar place in the year (bit 0 = the month of the first day, so
-- bit 5 = September), and each year says which months its terms bill. Every year there is runs from April to March and
-- gets today's pattern; one that did not would need its own, so then it stops here and nothing has changed.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.academic_year
    WHERE extract(month FROM start_date) <> 4 OR end_date <= start_date + interval '11 months'
  ) THEN
    RAISE EXCEPTION 's1_months gives every year the months of an April to March year, and found another. Nothing was changed.';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "fee_type" DROP CONSTRAINT "fee_type_month_mask";--> statement-breakpoint
ALTER TABLE "fee_type" DROP CONSTRAINT "fee_type_months_monthly";--> statement-breakpoint
ALTER TABLE "fee_plan_line" DROP CONSTRAINT "fee_plan_line_month_mask";--> statement-breakpoint
ALTER TABLE "fee_plan_line" DROP CONSTRAINT "fee_plan_line_month_amounts";--> statement-breakpoint
ALTER TABLE "fee_type" ALTER COLUMN "month_mask" SET DATA TYPE integer;--> statement-breakpoint
ALTER TABLE "fee_type" ALTER COLUMN "month_mask" SET DEFAULT 2147483647;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ALTER COLUMN "month_mask" SET DATA TYPE integer;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ALTER COLUMN "month_mask" SET DEFAULT 2147483647;--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "term_months" integer[];--> statement-breakpoint
-- April to June, September to December, January to March
UPDATE public.academic_year SET term_months = '{7,480,3584}';--> statement-breakpoint
ALTER TABLE "academic_year" ALTER COLUMN "term_months" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD COLUMN "months_from" date;--> statement-breakpoint
ALTER TABLE "fee_plan" ADD COLUMN "term_months" integer[];--> statement-breakpoint
-- the same months in their new places; all ten become "every month the year bills", but not for an approved child
UPDATE public.fee_type SET month_mask =
  CASE month_mask WHEN 1023 THEN 2147483647 ELSE (month_mask & 7) | ((month_mask >> 3) << 5) END;--> statement-breakpoint
UPDATE public.fee_plan_line l SET month_mask =
  CASE WHEN l.month_mask = 1023 AND p.frozen_at IS NULL THEN 2147483647
    ELSE (l.month_mask & 7) | ((l.month_mask >> 3) << 5) END
FROM public.fee_plan p WHERE p.id = l.fee_plan_id;--> statement-breakpoint
UPDATE public.fee_plan_line SET
  month_amounts = month_amounts[1:3] || '{NULL,NULL}'::integer[] || month_amounts[4:10]
WHERE month_amounts IS NOT NULL;--> statement-breakpoint
-- an approved child's plan keeps the year as it is today
UPDATE public.fee_plan p SET months_from = y.start_date, term_months = y.term_months
FROM public.academic_year y WHERE y.id = p.academic_year_id AND p.frozen_at IS NOT NULL;--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_term_months" CHECK (coalesce(cardinality("academic_year"."term_months") = 3 and "academic_year"."term_months"[1] > 0 and "academic_year"."term_months"[2] > 0 and "academic_year"."term_months"[3] > 0 and "academic_year"."term_months"[1] < ("academic_year"."term_months"[2] & -"academic_year"."term_months"[2]) and "academic_year"."term_months"[2] < ("academic_year"."term_months"[3] & -"academic_year"."term_months"[3]), false));--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_months_inside" CHECK ("academic_year"."term_months"[3] < power(2, (extract(year from "academic_year"."end_date") - extract(year from "academic_year"."start_date")) * 12 + extract(month from "academic_year"."end_date") - extract(month from "academic_year"."start_date") + 1));--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_month_mask" CHECK ("fee_type"."month_mask" >= 0);--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_months_monthly" CHECK ("fee_type"."charge_basis" = 'monthly' or "fee_type"."month_mask" = 2147483647);--> statement-breakpoint
ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_frozen_year" CHECK ("fee_plan"."frozen_at" is null or ("fee_plan"."months_from" is not null and coalesce(cardinality("fee_plan"."term_months") = 3 and "fee_plan"."term_months"[1] > 0 and "fee_plan"."term_months"[2] > 0 and "fee_plan"."term_months"[3] > 0 and "fee_plan"."term_months"[1] < ("fee_plan"."term_months"[2] & -"fee_plan"."term_months"[2]) and "fee_plan"."term_months"[2] < ("fee_plan"."term_months"[3] & -"fee_plan"."term_months"[3]), false)));--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_month_mask" CHECK ("fee_plan_line"."month_mask" >= 0);--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_month_amounts" CHECK ("fee_plan_line"."month_amounts" is null or (array_ndims("fee_plan_line"."month_amounts") = 1 and cardinality("fee_plan_line"."month_amounts") between 1 and 31 and 0 <= all("fee_plan_line"."month_amounts")));