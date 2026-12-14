CREATE TYPE "public"."appraisal_state" AS ENUM('to_fill', 'to_finish', 'finished');--> statement-breakpoint
CREATE TABLE "appraisal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"from_month" date NOT NULL,
	"to_month" date NOT NULL,
	"state" "appraisal_state" DEFAULT 'to_fill' NOT NULL,
	"started_on" date NOT NULL,
	"started_by" uuid,
	"marks" jsonb,
	"went_well" text,
	"improve" text,
	"filled_on" date,
	"filled_by" uuid,
	"note" text,
	"finished_on" date,
	"finished_by" uuid,
	"snapshot" jsonb,
	"moved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appraisal_months" CHECK (extract(day from "appraisal"."from_month") = 1 and extract(day from "appraisal"."to_month") = 1 and "appraisal"."from_month" <= "appraisal"."to_month"),
	CONSTRAINT "appraisal_filled" CHECK ("appraisal"."state" = 'to_fill' or ("appraisal"."marks" is not null and nullif(trim("appraisal"."went_well"), '') is not null and nullif(trim("appraisal"."improve"), '') is not null and "appraisal"."filled_on" is not null)),
	CONSTRAINT "appraisal_finished" CHECK (("appraisal"."state" = 'finished') = ("appraisal"."finished_on" is not null) and ("appraisal"."state" = 'finished') = ("appraisal"."snapshot" is not null))
);
--> statement-breakpoint
CREATE TABLE "staff_warning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"given_on" date NOT NULL,
	"reason" text NOT NULL,
	"path" text,
	"added_by" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "staff_warning_reason" CHECK (nullif(trim("staff_warning"."reason"), '') is not null),
	CONSTRAINT "staff_warning_path" CHECK ("staff_warning"."path" ~ '^staff/[0-9a-f-]{36}/[A-Za-z0-9._-]+\.pdf$')
);
--> statement-breakpoint
ALTER TABLE "appraisal" ADD CONSTRAINT "appraisal_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appraisal" ADD CONSTRAINT "appraisal_started_by_user_profile_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appraisal" ADD CONSTRAINT "appraisal_filled_by_user_profile_user_id_fk" FOREIGN KEY ("filled_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appraisal" ADD CONSTRAINT "appraisal_finished_by_user_profile_user_id_fk" FOREIGN KEY ("finished_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_warning" ADD CONSTRAINT "staff_warning_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_warning" ADD CONSTRAINT "staff_warning_added_by_user_profile_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appraisal_staff" ON "appraisal" USING btree ("staff_id");--> statement-breakpoint
CREATE INDEX "staff_warning_staff" ON "staff_warning" USING btree ("staff_id","given_on");--> statement-breakpoint
-- A finished appraisal never changes and is never removed (remaining-portals §3.11). Only who did what may go empty, when
-- that login is deleted (the foreign keys' SET NULL).
CREATE FUNCTION public.appraisal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE who text[] := ARRAY['started_by', 'filled_by', 'finished_by'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.state = 'finished' THEN RAISE EXCEPTION 'appraisal_is_finished'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.state = 'finished' AND to_jsonb(NEW) - who IS DISTINCT FROM to_jsonb(OLD) - who THEN
    RAISE EXCEPTION 'appraisal_is_finished';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER appraisal_guard BEFORE UPDATE OR DELETE ON public.appraisal FOR EACH ROW EXECUTE FUNCTION public.appraisal_guard();
--> statement-breakpoint
CREATE TRIGGER audit_appraisal AFTER INSERT OR UPDATE OR DELETE ON public.appraisal FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.appraisal ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_staff_warning AFTER INSERT OR UPDATE OR DELETE ON public.staff_warning FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.staff_warning ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.appraisal, public.staff_warning FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.appraisal_guard() FROM PUBLIC, anon, authenticated;
