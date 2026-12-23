CREATE TABLE "next_grade" (
	"grade_id" uuid PRIMARY KEY NOT NULL,
	"institution_id" uuid NOT NULL,
	"next_grade_id" uuid,
	CONSTRAINT "next_grade_not_itself" CHECK ("next_grade"."next_grade_id" <> "next_grade"."grade_id")
);
--> statement-breakpoint
ALTER TABLE "next_grade" ADD CONSTRAINT "next_grade_next_grade_id_grade_id_fk" FOREIGN KEY ("next_grade_id") REFERENCES "public"."grade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "next_grade" ADD CONSTRAINT "next_grade_grade_fk" FOREIGN KEY ("grade_id","institution_id") REFERENCES "public"."grade"("id","institution_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Hand-written from here (keep when this file is generated again).
CREATE TRIGGER audit_next_grade AFTER INSERT OR UPDATE OR DELETE ON public.next_grade FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.next_grade ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.next_grade FROM anon, authenticated;
--> statement-breakpoint
-- Today's next grades, by name (stage 5, "The test data"): adds rows only. An empty `at` is the grade's own
-- institution, else the institution of that short code (its name may be changed on screen 10, its code is unique);
-- an empty `next` is "Leaves". A grade that cannot be matched gets no row ("Not set" on screen 10).
WITH step(name, next, at) AS (VALUES
  ('PRE-KG', 'KG-1', NULL), ('KG-1', 'KG-2', NULL), ('KG-2', 'GRADE-1', 'RLC'),
  ('GRADE-1', 'GRADE-2', NULL), ('GRADE-2', 'GRADE-3', NULL), ('GRADE-3', 'GRADE-4', NULL),
  ('GRADE-4', 'GRADE-5', NULL), ('GRADE-5', 'GRADE-6', NULL), ('GRADE-6', 'GRADE-7', NULL),
  ('GRADE-7', 'GRADE-8', NULL), ('GRADE-8', 'GRADE-9', NULL), ('GRADE-9', NULL, NULL)
)
INSERT INTO public.next_grade (grade_id, institution_id, next_grade_id)
SELECT g.id, g.institution_id, n.id
FROM public.grade g
JOIN step s ON s.name = g.name
LEFT JOIN public.institution i ON i.short_code = s.at
LEFT JOIN public.grade n ON n.name = s.next AND n.institution_id = CASE WHEN s.at IS NULL THEN g.institution_id ELSE i.id END
WHERE s.next IS NULL OR n.id IS NOT NULL
ON CONFLICT (grade_id) DO NOTHING;
