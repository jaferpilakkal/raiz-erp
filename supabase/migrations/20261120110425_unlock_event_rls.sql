-- ADR-021: unlock_event records every lock switch turned on (screen 13). Audited like export_log (every public table
-- has the trigger) and append-only like change_log. RLS on, zero policies (ADR-002).
CREATE TRIGGER audit_unlock_event AFTER INSERT OR UPDATE OR DELETE ON public.unlock_event FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.unlock_event_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION 'unlock_event is append-only'; END $$;
--> statement-breakpoint
CREATE TRIGGER unlock_event_no_change BEFORE UPDATE OR DELETE ON public.unlock_event FOR EACH ROW EXECUTE FUNCTION public.unlock_event_immutable();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.unlock_event_immutable() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.unlock_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
