-- Audit trigger: records every insert/update/delete with the actor set by withActor().
CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor  uuid := nullif(current_setting('app.actor_id', true), '')::uuid;
  v_reason text := nullif(current_setting('app.reason', true), '');
  v_old    jsonb := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_new    jsonb := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_src    jsonb := coalesce(v_new, v_old);
  v_cols   text[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT array_agg(k ORDER BY k) INTO v_cols
    FROM jsonb_object_keys(v_new) k WHERE v_new -> k IS DISTINCT FROM v_old -> k;
    IF v_cols IS NULL THEN RETURN NEW; END IF; -- no real change
  END IF;
  INSERT INTO public.change_log (actor_user_id, table_name, row_id, action, old, new, changed_columns, reason)
  VALUES (v_actor, TG_TABLE_NAME,
          coalesce(v_src ->> 'id', v_src ->> 'user_id')::uuid,
          lower(TG_OP)::public.audit_action, v_old, v_new, v_cols, v_reason);
  RETURN coalesce(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_academic_year AFTER INSERT OR UPDATE OR DELETE ON public.academic_year FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_institution AFTER INSERT OR UPDATE OR DELETE ON public.institution FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_user_profile AFTER INSERT OR UPDATE OR DELETE ON public.user_profile FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_staff_access AFTER INSERT OR UPDATE OR DELETE ON public.staff_access FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
-- change_log is append-only and written only by the trigger.
CREATE OR REPLACE FUNCTION public.change_log_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'change_log is append-only'; END $$;
--> statement-breakpoint
CREATE TRIGGER change_log_no_update BEFORE UPDATE OR DELETE ON public.change_log FOR EACH ROW EXECUTE FUNCTION public.change_log_immutable();
--> statement-breakpoint
-- RLS on, zero policies: the Data API exposes nothing (ADR-002). Server connects as a role that bypasses RLS.
ALTER TABLE public.academic_year ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.institution ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.user_profile ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_access ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.change_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.audit_row() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DO $$ BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon, authenticated;
  END IF;
END $$;
