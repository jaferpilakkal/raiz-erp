-- The area belongs to the school year (DR-07): it moves from the child to the enrolment, beside "uses transport" and the
-- pick-up point. Rewrites rows: the owner's Q37.
ALTER TABLE "enrolment" ADD COLUMN "area_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "transport_until" date;--> statement-breakpoint
-- fill: names without a schema, so that the test can run this very statement on rows of its own
WITH line AS (
  -- the months a line bills, the ones a withdrawal took off counted as ticked: a withdrawal is no stop
  SELECT l.fee_plan_id, l.area_id, p.months_from, b.billed,
         (l.month_mask | coalesce(l.unticked_mask, 0)) & b.billed AS ticked
  FROM fee_plan_line l
  JOIN fee_plan p ON p.id = l.fee_plan_id AND p.frozen_at IS NOT NULL
  CROSS JOIN LATERAL (SELECT p.term_months[1] | p.term_months[2] | p.term_months[3] AS billed) b
  WHERE l.kind = 'transport' AND NOT l.is_removed
), last_line AS (
  -- of several areas, the one ridden last
  SELECT DISTINCT ON (fee_plan_id) *, floor(log(2, ticked))::int AS last_month, floor(log(2, billed))::int AS last_billed
  FROM line WHERE ticked > 0
  ORDER BY fee_plan_id, floor(log(2, ticked)) DESC, area_id
), fact AS (
  SELECT e.id,
         coalesce(l.area_id,
                  (SELECT a.id FROM area a WHERE a.id = s.area_id AND a.institution_id = e.institution_id),
                  (SELECT f.area_id FROM application f WHERE f.id = e.application_id)) AS area_id,
         e.transport_opt_in OR l.fee_plan_id IS NOT NULL AS rides,
         CASE WHEN l.last_month < l.last_billed
              THEN (date_trunc('month', l.months_from::timestamp) + make_interval(months => l.last_month + 1) - interval '1 day')::date
         END AS until
  FROM enrolment e
  JOIN student s ON s.id = e.student_id
  LEFT JOIN last_line l ON l.fee_plan_id = e.fee_plan_id
)
UPDATE enrolment e SET area_id = fact.area_id, transport_opt_in = fact.rides, transport_until = fact.until
FROM fact WHERE fact.id = e.id;--> statement-breakpoint
-- fill ends
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.enrolment WHERE transport_opt_in AND area_id IS NULL;
  IF n > 0 THEN RAISE EXCEPTION '% enrolments use transport and have no area: nothing is changed', n; END IF;
END $$;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_area_fk" FOREIGN KEY ("area_id","institution_id") REFERENCES "public"."area"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_transport_area" CHECK (not "enrolment"."transport_opt_in" or "enrolment"."area_id" is not null);--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_transport_until" CHECK ("enrolment"."transport_until" is null or "enrolment"."transport_opt_in");--> statement-breakpoint
ALTER TABLE "student" DROP CONSTRAINT "student_area_id_area_id_fk";--> statement-breakpoint
ALTER TABLE "student" DROP COLUMN "area_id";
