CREATE TABLE "hr_start" (
	"one" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_start_one" CHECK ("hr_start"."one")
);
--> statement-breakpoint
ALTER TABLE "hr_start" ADD CONSTRAINT "hr_start_confirmed_by_user_profile_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Once the list of H13 is confirmed (a row in hr_start), every login belongs to a staff record (ADR-046): a role is not
-- given to a login without one, and a record does not let go of a login that has a role. A Super Admin has no role rows.
CREATE FUNCTION public.staff_access_record() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM hr_start) AND NOT EXISTS (SELECT 1 FROM staff_member WHERE user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'staff_access_no_record';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_access_record BEFORE INSERT OR UPDATE OF user_id ON public.staff_access FOR EACH ROW EXECUTE FUNCTION public.staff_access_record();
--> statement-breakpoint
CREATE FUNCTION public.staff_member_login() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- a login that is being deleted takes its roles with it: user_profile is gone by then
  IF OLD.user_id IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.user_id IS DISTINCT FROM OLD.user_id)
     AND EXISTS (SELECT 1 FROM hr_start)
     AND EXISTS (SELECT 1 FROM staff_access a JOIN user_profile p USING (user_id) WHERE a.user_id = OLD.user_id) THEN
    RAISE EXCEPTION 'staff_member_has_login';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_member_login BEFORE UPDATE OF user_id OR DELETE ON public.staff_member FOR EACH ROW EXECUTE FUNCTION public.staff_member_login();
--> statement-breakpoint
CREATE TRIGGER audit_hr_start AFTER INSERT OR UPDATE OR DELETE ON public.hr_start FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.hr_start ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.hr_start FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.staff_access_record(), public.staff_member_login() FROM PUBLIC, anon, authenticated;
