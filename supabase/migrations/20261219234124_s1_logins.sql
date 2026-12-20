-- Logins and roles (stage 1, PR 11; agreed lines B4, B5; DR-28). The two triggers of m18_start, after HR has started:
-- a role needs a login whose person one of the institutions employs, not only a record or a bare name; and a name the
-- books knew a login by lets it go to its staff record, while a record itself still keeps a login that has a role.
CREATE OR REPLACE FUNCTION public.staff_access_record() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM hr_start) AND NOT EXISTS (
    SELECT 1 FROM staff_member m JOIN staff_employment e ON e.staff_id = m.id
    WHERE m.user_id = NEW.user_id AND e.joined_on IS NOT NULL
      AND (e.last_day IS NULL OR e.last_day >= (now() AT TIME ZONE 'Asia/Dubai')::date)
  ) THEN
    RAISE EXCEPTION 'staff_access_no_record';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.staff_member_login() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- a login that is being deleted takes its roles with it: user_profile is gone by then
  IF OLD.user_id IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.user_id IS DISTINCT FROM OLD.user_id)
     AND EXISTS (SELECT 1 FROM hr_start)
     AND (TG_OP = 'DELETE' OR EXISTS (SELECT 1 FROM staff_employment e WHERE e.staff_id = OLD.id AND e.joined_on IS NOT NULL))
     AND EXISTS (SELECT 1 FROM staff_access a JOIN user_profile p USING (user_id) WHERE a.user_id = OLD.user_id) THEN
    RAISE EXCEPTION 'staff_member_has_login';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
