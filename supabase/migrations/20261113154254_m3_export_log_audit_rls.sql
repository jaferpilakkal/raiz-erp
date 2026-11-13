-- M3 review: CSV exports are audited (standards §1.6). Audit trigger + RLS (on, zero policies) for export_log.
CREATE TRIGGER audit_export_log AFTER INSERT OR UPDATE OR DELETE ON public.export_log FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.export_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
