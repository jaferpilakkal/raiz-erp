-- M10 (ADR-027): number_counter is audited like every public table, RLS on with no policies (ADR-002), and the Data API
-- roles hold nothing on it.
CREATE TRIGGER audit_number_counter AFTER INSERT OR UPDATE OR DELETE ON public.number_counter FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.number_counter ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.number_counter FROM anon, authenticated;
