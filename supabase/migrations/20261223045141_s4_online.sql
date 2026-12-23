-- Paying online by Nomod (stage 4 PR 6, ADR-060). Four new tables; a payment, its term entry and its fee entry may now
-- have no staff member, when the parent paid online. No row changes.
CREATE TYPE "public"."online_payment_source" AS ENUM('login', 'link', 'elsewhere');--> statement-breakpoint
CREATE TYPE "public"."online_payment_status" AS ENUM('waiting', 'paid', 'to_match', 'matched', 'paid_back');--> statement-breakpoint
CREATE TYPE "public"."online_payment_why" AS ENUM('amount', 'above_pending', 'not_ours', 'not_ready', 'twice', 'no_charge');--> statement-breakpoint
CREATE TYPE "public"."pay_what" AS ENUM('month', 'all');--> statement-breakpoint
CREATE TABLE "nomod_event" (
	"institution_id" uuid NOT NULL,
	"event_id" text NOT NULL,
	"type" text NOT NULL,
	"charge_id" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nomod_event_pk" PRIMARY KEY("institution_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "online_payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"family_id" uuid,
	"what" "pay_what",
	"amount_fils" integer NOT NULL,
	"paid_fils" integer,
	"currency" text DEFAULT 'AED' NOT NULL,
	"source" "online_payment_source" NOT NULL,
	"status" "online_payment_status" DEFAULT 'waiting' NOT NULL,
	"why" "online_payment_why",
	"checkout_id" text,
	"charge_id" text,
	"paid_at" timestamp with time zone,
	"fee_fils" integer,
	"asked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	CONSTRAINT "online_payment_checkout_id_unique" UNIQUE("checkout_id"),
	CONSTRAINT "online_payment_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "online_payment_amount" CHECK ("online_payment"."amount_fils" > 0 and ("online_payment"."paid_fils" is null or "online_payment"."paid_fils" > 0)),
	CONSTRAINT "online_payment_fee" CHECK ("online_payment"."fee_fils" >= 0),
	CONSTRAINT "online_payment_paid" CHECK (("online_payment"."status" = 'waiting') = ("online_payment"."paid_at" is null) and ("online_payment"."paid_at" is null) = ("online_payment"."paid_fils" is null)),
	CONSTRAINT "online_payment_why_kept" CHECK (("online_payment"."why" is not null) = ("online_payment"."status" in ('to_match', 'matched', 'paid_back'))),
	CONSTRAINT "online_payment_decided" CHECK (("online_payment"."status" in ('matched', 'paid_back')) = ("online_payment"."decided_by" is not null)
        and ("online_payment"."decided_by" is null) = ("online_payment"."decided_at" is null)),
	CONSTRAINT "online_payment_asked" CHECK (case "online_payment"."source"
        when 'login' then "online_payment"."family_id" is not null and "online_payment"."what" is not null
        when 'link' then "online_payment"."family_id" is null and "online_payment"."what" is not null
        else "online_payment"."family_id" is null and "online_payment"."what" is null
      end)
);
--> statement-breakpoint
CREATE TABLE "online_payment_part" (
	"online_payment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	CONSTRAINT "online_payment_part_pk" PRIMARY KEY("online_payment_id","enrolment_id"),
	CONSTRAINT "online_payment_part_amount" CHECK ("online_payment_part"."amount" > 0 and "online_payment_part"."amount" <= 9999999)
);
--> statement-breakpoint
CREATE TABLE "pay_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"what" "pay_what" NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pay_link_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "payment" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "term_entry" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "book_entry" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment" ADD COLUMN "online_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "nomod_event" ADD CONSTRAINT "nomod_event_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_payment" ADD CONSTRAINT "online_payment_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_payment" ADD CONSTRAINT "online_payment_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_payment" ADD CONSTRAINT "online_payment_decided_by_user_profile_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_payment_part" ADD CONSTRAINT "online_payment_part_payment_fk" FOREIGN KEY ("online_payment_id","institution_id") REFERENCES "public"."online_payment"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "online_payment_part" ADD CONSTRAINT "online_payment_part_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_link" ADD CONSTRAINT "pay_link_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_link" ADD CONSTRAINT "pay_link_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "online_payment_charge_once" ON "online_payment" USING btree ("institution_id",(replace(regexp_replace(lower("charge_id"), '^ch_', ''), '-', '')));--> statement-breakpoint
CREATE INDEX "online_payment_institution_status" ON "online_payment" USING btree ("institution_id","status");--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_online_payment_fk" FOREIGN KEY ("online_payment_id","institution_id") REFERENCES "public"."online_payment"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_online_once" UNIQUE("online_payment_id","enrolment_id");--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_taken_by" CHECK (("payment"."created_by" is null) = ("payment"."online_payment_id" is not null));--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_taken_by" CHECK ("term_entry"."created_by" is not null or "term_entry"."kind" = 'payment');--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_taken_by" CHECK ("book_entry"."created_by" is not null or "book_entry"."kind" = 'fee');
--> statement-breakpoint
-- Hand-written from here. An online payment is kept: it only moves forward, what was asked never changes, and what
-- Nomod reported is written once.
CREATE FUNCTION public.online_payment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  k text;
  o jsonb;
  n jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'online_payment rows are kept'; END IF;
  o := to_jsonb(OLD);
  n := to_jsonb(NEW);
  FOREACH k IN ARRAY ARRAY['id', 'institution_id', 'family_id', 'what', 'amount_fils', 'source', 'asked_by', 'created_at'] LOOP
    IF n -> k IS DISTINCT FROM o -> k THEN RAISE EXCEPTION 'online_payment: % never changes', k; END IF;
  END LOOP;
  -- what Nomod reports names its currency, once: with the leaving of 'waiting'
  IF OLD.status <> 'waiting' AND NEW.currency <> OLD.currency THEN RAISE EXCEPTION 'online_payment: currency never changes'; END IF;
  FOREACH k IN ARRAY ARRAY['why', 'checkout_id', 'charge_id', 'paid_at', 'paid_fils', 'fee_fils', 'decided_by', 'decided_at'] LOOP
    IF o ->> k IS NOT NULL AND n -> k IS DISTINCT FROM o -> k THEN RAISE EXCEPTION 'online_payment: % is written once', k; END IF;
  END LOOP;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'waiting' AND NEW.status IN ('paid', 'to_match'))
    OR (OLD.status = 'to_match' AND NEW.status IN ('matched', 'paid_back'))
  ) THEN RAISE EXCEPTION 'online_payment: % cannot become %', OLD.status, NEW.status; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER online_payment_guard BEFORE UPDATE OR DELETE ON public.online_payment FOR EACH ROW EXECUTE FUNCTION public.online_payment_guard();
--> statement-breakpoint
CREATE TRIGGER online_payment_part_no_change BEFORE UPDATE OR DELETE ON public.online_payment_part FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER nomod_event_no_change BEFORE UPDATE OR DELETE ON public.nomod_event FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER online_payment_no_truncate BEFORE TRUNCATE ON public.online_payment FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER online_payment_part_no_truncate BEFORE TRUNCATE ON public.online_payment_part FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER nomod_event_no_truncate BEFORE TRUNCATE ON public.nomod_event FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_online_payment AFTER INSERT OR UPDATE OR DELETE ON public.online_payment FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_online_payment_part AFTER INSERT OR UPDATE OR DELETE ON public.online_payment_part FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_nomod_event AFTER INSERT OR UPDATE OR DELETE ON public.nomod_event FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_pay_link AFTER INSERT OR UPDATE OR DELETE ON public.pay_link FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.online_payment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.online_payment_part ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.nomod_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.pay_link ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.online_payment, public.online_payment_part, public.nomod_event, public.pay_link FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.online_payment_guard() FROM PUBLIC, anon, authenticated;
