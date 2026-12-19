ALTER TABLE "refund_request" DROP CONSTRAINT "refund_request_enrolment_id_enrolment_id_fk";
--> statement-breakpoint
ALTER TABLE "refund_request" DROP CONSTRAINT "refund_request_institution_id_institution_id_fk";
--> statement-breakpoint
-- Each request gets its enrolment's year. One that names another institution than its enrolment's stops the key below.
ALTER TABLE "refund_request" ADD COLUMN "academic_year_id" uuid;--> statement-breakpoint
UPDATE public.refund_request r SET academic_year_id = e.academic_year_id FROM public.enrolment e WHERE e.id = r.enrolment_id;--> statement-breakpoint
ALTER TABLE "refund_request" ALTER COLUMN "academic_year_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Hand-written from here: a request is decided once (stage 1, PR 8; DR-25). What was asked never changes.
CREATE FUNCTION public.refund_request_decided_once() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.status <> 'pending' OR NEW.status = 'pending'
    OR (to_jsonb(NEW) - 'status' - 'decided_by' - 'decided_at' - 'decline_reason' - 'refund_id')
       IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'decided_by' - 'decided_at' - 'decline_reason' - 'refund_id')
  THEN RAISE EXCEPTION 'a refund request is decided once: ask again with a new one'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER refund_request_decided_once BEFORE UPDATE ON public.refund_request FOR EACH ROW EXECUTE FUNCTION public.refund_request_decided_once();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.refund_request_decided_once() FROM PUBLIC, anon, authenticated;
