-- One family above the children (DR-05): the parents move from the child to the family, one father and one mother for all
-- its children, and the home (villa) with them; the form's email is the family's login email. Rewrites rows: the owner's Q40.
CREATE TABLE "family" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"login_email" text,
	"villa_details" text,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "family_id" uuid;--> statement-breakpoint
ALTER TABLE "guardian" ADD COLUMN "family_id" uuid;--> statement-breakpoint
-- fill: names without a schema, so that the test can run these very statements on rows of its own
-- one family for each email the children give, one of its own for a child with none
WITH keyed AS (
  SELECT id, coalesce(nullif(lower(btrim(email)), ''), id::text) AS key FROM student
), made AS (
  SELECT key, gen_random_uuid() AS family_id FROM keyed GROUP BY key
)
UPDATE student s SET family_id = made.family_id FROM keyed JOIN made USING (key) WHERE keyed.id = s.id;--> statement-breakpoint
-- the home is the newest-approved child's that has one
INSERT INTO family (id, login_email, villa_details)
SELECT s.family_id, nullif(lower(btrim(min(s.email))), ''),
  (array_agg(s.villa_details ORDER BY n.approved_at DESC NULLS LAST, s.id) FILTER (WHERE btrim(s.villa_details) <> ''))[1]
FROM student s
LEFT JOIN (SELECT student_id, max(approved_at) AS approved_at FROM enrolment GROUP BY student_id) n ON n.student_id = s.id
GROUP BY s.family_id;--> statement-breakpoint
-- per relation, the row of the newest-approved child that has one; the others go
UPDATE guardian g SET family_id = kept.family_id FROM (
  SELECT DISTINCT ON (s.family_id, p.relation) p.id, s.family_id
  FROM guardian p
  JOIN student s ON s.id = p.student_id
  LEFT JOIN (SELECT student_id, max(approved_at) AS approved_at FROM enrolment GROUP BY student_id) n ON n.student_id = s.id
  ORDER BY s.family_id, p.relation, n.approved_at DESC NULLS LAST, s.id
) kept WHERE kept.id = g.id;--> statement-breakpoint
DELETE FROM guardian WHERE family_id IS NULL;--> statement-breakpoint
-- fill ends
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.student WHERE family_id IS NULL;
  IF n > 0 THEN RAISE EXCEPTION '% students have no family: nothing is changed', n; END IF;
END $$;--> statement-breakpoint
ALTER TABLE "student" ALTER COLUMN "family_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "guardian" ALTER COLUMN "family_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "family" ADD CONSTRAINT "family_login_email" UNIQUE("login_email");--> statement-breakpoint
ALTER TABLE "family" ADD CONSTRAINT "family_login_email_normalised" CHECK ("family"."login_email" = lower(btrim("family"."login_email")) and "family"."login_email" <> '');--> statement-breakpoint
ALTER TABLE "guardian" DROP CONSTRAINT "guardian_student_relation";--> statement-breakpoint
ALTER TABLE "guardian" DROP CONSTRAINT "guardian_student_id_student_id_fk";
--> statement-breakpoint
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student" ADD CONSTRAINT "student_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_family" ON "student" USING btree ("family_id");--> statement-breakpoint
ALTER TABLE "guardian" DROP COLUMN "student_id";--> statement-breakpoint
ALTER TABLE "student" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "student" DROP COLUMN "villa_details";--> statement-breakpoint
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_family_relation" UNIQUE("family_id","relation");--> statement-breakpoint
CREATE TRIGGER audit_family AFTER INSERT OR UPDATE OR DELETE ON public.family FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.family ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.family FROM anon, authenticated;
