-- Retention (M9b, requirements §6 Q10 and Q20, the owner's answer of 18 Nov 2026): rejected applications are purged
-- 12 months after rejection, with their photos and their audit copies. The audit log stays append-only for
-- everything else: only the retention job's own transaction (app.retention_purge = 'on', set by purgeRejected) may
-- delete, and only rows of the tables an application's data is copied into.
CREATE OR REPLACE FUNCTION public.change_log_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.retention_purge', true) = 'on'
     AND OLD.table_name IN ('application', 'fee_plan', 'fee_plan_line', 'discount') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'change_log is append-only';
END $$;
--> statement-breakpoint
-- Found by the M9b restore drill: these two were still open to the API roles (nothing exposes them; closed anyway).
REVOKE ALL ON FUNCTION public.change_log_immutable() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON SEQUENCE public.change_log_id_seq FROM anon, authenticated;
