-- M3: audit trigger + RLS (on, zero policies) for application, RLS for rate_limit, the private photos bucket.
CREATE TRIGGER audit_application AFTER INSERT OR UPDATE OR DELETE ON public.application FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.application ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- rate_limit is operational counters, not business data: RLS on, no trigger.
ALTER TABLE public.rate_limit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.application
  ADD CONSTRAINT application_emirates_id_format CHECK (emirates_id IS NULL OR emirates_id ~ '^784-[0-9]{4}-[0-9]{7}-[0-9]$'),
  ADD CONSTRAINT application_emirates_id_expiry CHECK (emirates_id IS NULL OR emirates_id_valid_to IS NOT NULL),
  ADD CONSTRAINT application_photo_path_shape CHECK (photo_path IS NULL OR photo_path ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]+$');
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
-- Private bucket: no policies on storage.objects, so only the server (service role) can read or write.
-- The server re-encodes every photo to JPEG (<= 800 px) before storing; these limits are a second fence.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('photos', 'photos', false, 2097152, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;
