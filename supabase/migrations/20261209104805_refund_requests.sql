CREATE TYPE "public"."refund_request_status" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TABLE "refund_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"term" smallint NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "refund_request_status" DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"refund_id" uuid,
	CONSTRAINT "refund_request_term" CHECK ("refund_request"."term" between 1 and 3),
	CONSTRAINT "refund_request_amount" CHECK ("refund_request"."amount" > 0 and "refund_request"."amount" <= 9999999),
	CONSTRAINT "refund_request_reason" CHECK (nullif(trim("refund_request"."reason"), '') is not null),
	CONSTRAINT "refund_request_decision" CHECK (case "refund_request"."status"
        when 'pending' then "refund_request"."decided_by" is null and "refund_request"."decided_at" is null and "refund_request"."refund_id" is null and "refund_request"."decline_reason" is null
        when 'approved' then "refund_request"."decided_by" is not null and "refund_request"."decided_at" is not null and "refund_request"."refund_id" is not null and "refund_request"."decline_reason" is null
        else "refund_request"."decided_by" is not null and "refund_request"."decided_at" is not null and "refund_request"."refund_id" is null and nullif(trim("refund_request"."decline_reason"), '') is not null
      end)
);
--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_requested_by_user_profile_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_decided_by_user_profile_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_refund_fk" FOREIGN KEY ("refund_id","enrolment_id") REFERENCES "public"."refund"("id","enrolment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "refund_request_one_pending" ON "refund_request" USING btree ("enrolment_id","term") WHERE "refund_request"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "refund_request_institution_status" ON "refund_request" USING btree ("institution_id","status");
--> statement-breakpoint
-- Hand-written from here (the owner's changes of 8 Dec 2026, PR 2). A request is not a money row: it is written once
-- when asked for and once when decided, so it has no insert-only trigger; every write is audited like the rest.
CREATE TRIGGER audit_refund_request AFTER INSERT OR UPDATE OR DELETE ON public.refund_request FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.refund_request ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.refund_request FROM anon, authenticated;
