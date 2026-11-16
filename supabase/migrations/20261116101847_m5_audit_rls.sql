-- M5: audit trigger + RLS (on, zero policies) for the fee plan tables and guardian (ADR-002, ADR-004).
CREATE TRIGGER audit_fee_plan AFTER INSERT OR UPDATE OR DELETE ON public.fee_plan FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_fee_plan_line AFTER INSERT OR UPDATE OR DELETE ON public.fee_plan_line FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_discount AFTER INSERT OR UPDATE OR DELETE ON public.discount FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_guardian AFTER INSERT OR UPDATE OR DELETE ON public.guardian FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.fee_plan ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.fee_plan_line ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.discount ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.guardian ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
