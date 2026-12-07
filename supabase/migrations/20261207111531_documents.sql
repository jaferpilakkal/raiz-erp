ALTER TABLE "application" ADD COLUMN "emirates_id_doc_path" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "sponsor_emirates_id_doc_path" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "passport_doc_path" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "other_doc_path" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "emirates_id_doc_path" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "sponsor_emirates_id_doc_path" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "passport_doc_path" text;--> statement-breakpoint
ALTER TABLE "student" ADD COLUMN "other_doc_path" text;--> statement-breakpoint
-- The four documents (owner, 7 Dec 2026, ADR-038), shaped like the photo's path: a form's under its own folder, a
-- student's under the form it came from or its own.
ALTER TABLE "application"
  ADD CONSTRAINT application_doc_paths_shape CHECK (
    (emirates_id_doc_path IS NULL OR emirates_id_doc_path ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
    AND (sponsor_emirates_id_doc_path IS NULL OR sponsor_emirates_id_doc_path ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
    AND (passport_doc_path IS NULL OR passport_doc_path ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
    AND (other_doc_path IS NULL OR other_doc_path ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
  );
--> statement-breakpoint
ALTER TABLE "student"
  ADD CONSTRAINT student_doc_paths_shape CHECK (
    (emirates_id_doc_path IS NULL OR emirates_id_doc_path ~ '^(applications|students)/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
    AND (sponsor_emirates_id_doc_path IS NULL OR sponsor_emirates_id_doc_path ~ '^(applications|students)/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
    AND (passport_doc_path IS NULL OR passport_doc_path ~ '^(applications|students)/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
    AND (other_doc_path IS NULL OR other_doc_path ~ '^(applications|students)/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
  );
--> statement-breakpoint
-- Private buckets: no policies on storage.objects, so only the server (service role) reads or writes them.
-- `documents`: one joined PDF per document (two parts of 2 MB at most, plus the PDF's own overhead).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('documents', 'documents', false, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
-- `uploads`: the parts as they are chosen, checked and re-encoded by the server, deleted once joined or after a day.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('uploads', 'uploads', false, 2097152, ARRAY['image/jpeg', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;
