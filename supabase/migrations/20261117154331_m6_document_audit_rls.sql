-- M6: audit trigger + RLS (on, zero policies) for document; versions are never changed or deleted (data-model §3);
-- the private institution-assets bucket for logos and letterheads (architecture §8).
CREATE TRIGGER audit_document AFTER INSERT OR UPDATE OR DELETE ON public.document FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.document_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION 'document versions are kept: a change is a new version'; END $$;
--> statement-breakpoint
CREATE TRIGGER document_no_change BEFORE UPDATE OR DELETE ON public.document FOR EACH ROW EXECUTE FUNCTION public.document_immutable();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.document_immutable() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.document ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
-- Private bucket: no policies on storage.objects, so only the server (service role) reads or writes. The server
-- re-encodes every logo and letterhead to PNG (<= 2000 px) before storing; these limits are a second fence.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('institution-assets', 'institution-assets', false, 2097152, ARRAY['image/png'])
ON CONFLICT (id) DO NOTHING;
