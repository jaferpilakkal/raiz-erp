-- M4: audit trigger + RLS (on, zero policies) for student and enrolment (ADR-015).
CREATE TRIGGER audit_student AFTER INSERT OR UPDATE OR DELETE ON public.student FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_enrolment AFTER INSERT OR UPDATE OR DELETE ON public.enrolment FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.student ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.enrolment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
