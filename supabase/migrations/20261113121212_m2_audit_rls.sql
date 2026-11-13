-- Audit trigger + RLS (on, zero policies) for every M2 table, same as M0 (ADR-002, ADR-004).
CREATE TRIGGER audit_program AFTER INSERT OR UPDATE OR DELETE ON public.program FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.program ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_institution_program AFTER INSERT OR UPDATE OR DELETE ON public.institution_program FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.institution_program ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_grade AFTER INSERT OR UPDATE OR DELETE ON public.grade FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.grade ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_area AFTER INSERT OR UPDATE OR DELETE ON public.area FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.area ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_transport_rate AFTER INSERT OR UPDATE OR DELETE ON public.transport_rate FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.transport_rate ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_tuition_rate AFTER INSERT OR UPDATE OR DELETE ON public.tuition_rate FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.tuition_rate ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_fee_type AFTER INSERT OR UPDATE OR DELETE ON public.fee_type FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.fee_type ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_fee_type_amount AFTER INSERT OR UPDATE OR DELETE ON public.fee_type_amount FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.fee_type_amount ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_staff_member AFTER INSERT OR UPDATE OR DELETE ON public.staff_member FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.staff_member ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_division AFTER INSERT OR UPDATE OR DELETE ON public.division FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.division ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
