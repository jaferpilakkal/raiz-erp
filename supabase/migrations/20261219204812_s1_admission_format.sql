-- Two institutions never number students in one format (stage 1, PR 6; DR-81): no shared format to start with, and where
-- Raiz Global holds the format of another institution, it gets its own, as drawn on screen 10. Numbers given stay.
ALTER TABLE "institution" ALTER COLUMN "admission_no_format" DROP DEFAULT;--> statement-breakpoint
UPDATE public.institution i SET admission_no_format = 'RZG-{YYYY}-{NNN}'
WHERE i.id = '11111111-1111-4111-8111-111111111111'
  AND EXISTS (
    SELECT 1 FROM public.institution o
    WHERE o.id <> i.id
      AND regexp_replace(upper(btrim(o.admission_no_format)), '\{N+\}', '{N}')
        = regexp_replace(upper(btrim(i.admission_no_format)), '\{N+\}', '{N}')
  );
