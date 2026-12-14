ALTER TABLE "day_close" ADD CONSTRAINT "day_close_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
CREATE TABLE "day_close_box" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"day_close_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"expected_fils" bigint NOT NULL,
	"counted_fils" bigint NOT NULL,
	"reason" text,
	CONSTRAINT "day_close_box_once" UNIQUE("day_close_id","account_id"),
	CONSTRAINT "day_close_box_reason" CHECK (("day_close_box"."counted_fils" <> "day_close_box"."expected_fils") = ("day_close_box"."reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "day_close_collector" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"day_close_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"mode" "payment_mode" NOT NULL,
	"receipts_fils" bigint NOT NULL,
	"handed_fils" bigint NOT NULL,
	CONSTRAINT "day_close_collector_once" UNIQUE("day_close_id","user_id","mode")
);
--> statement-breakpoint
CREATE TABLE "receipt_flag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"note" text NOT NULL,
	"flagged_by" uuid NOT NULL,
	"flagged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_note" text,
	"settled_by" uuid,
	"settled_at" timestamp with time zone,
	CONSTRAINT "receipt_flag_entry_id_unique" UNIQUE("entry_id"),
	CONSTRAINT "receipt_flag_note" CHECK (nullif(trim("receipt_flag"."note"), '') is not null),
	CONSTRAINT "receipt_flag_settled" CHECK (num_nonnulls("receipt_flag"."settled_note", "receipt_flag"."settled_by", "receipt_flag"."settled_at") in (0, 3) and ("receipt_flag"."settled_note" is null or nullif(trim("receipt_flag"."settled_note"), '') is not null))
);
--> statement-breakpoint
ALTER TABLE "day_close_box" ADD CONSTRAINT "day_close_box_day_fk" FOREIGN KEY ("day_close_id","institution_id") REFERENCES "public"."day_close"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_close_box" ADD CONSTRAINT "day_close_box_account_fk" FOREIGN KEY ("account_id","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_close_collector" ADD CONSTRAINT "day_close_collector_user_id_user_profile_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_close_collector" ADD CONSTRAINT "day_close_collector_day_fk" FOREIGN KEY ("day_close_id","institution_id") REFERENCES "public"."day_close"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_flag" ADD CONSTRAINT "receipt_flag_flagged_by_user_profile_user_id_fk" FOREIGN KEY ("flagged_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_flag" ADD CONSTRAINT "receipt_flag_settled_by_user_profile_user_id_fk" FOREIGN KEY ("settled_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_flag" ADD CONSTRAINT "receipt_flag_entry_fk" FOREIGN KEY ("entry_id","institution_id") REFERENCES "public"."book_entry"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- A close keeps what was counted (ADR-026), as day_close itself.
CREATE TRIGGER day_close_box_no_change BEFORE UPDATE OR DELETE ON public.day_close_box FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER day_close_collector_no_change BEFORE UPDATE OR DELETE ON public.day_close_collector FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
-- A flag stays as it was written; it is settled once.
CREATE FUNCTION public.receipt_flag_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.settled_at IS NOT NULL
     OR to_jsonb(NEW) - ARRAY['settled_note', 'settled_by', 'settled_at']
        IS DISTINCT FROM to_jsonb(OLD) - ARRAY['settled_note', 'settled_by', 'settled_at'] THEN
    RAISE EXCEPTION 'books_flag_settled';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER receipt_flag_guard BEFORE UPDATE OR DELETE ON public.receipt_flag FOR EACH ROW EXECUTE FUNCTION public.receipt_flag_guard();
--> statement-breakpoint
CREATE TRIGGER day_close_box_no_truncate BEFORE TRUNCATE ON public.day_close_box FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER day_close_collector_no_truncate BEFORE TRUNCATE ON public.day_close_collector FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER receipt_flag_no_truncate BEFORE TRUNCATE ON public.receipt_flag FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_day_close_box AFTER INSERT OR UPDATE OR DELETE ON public.day_close_box FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_day_close_collector AFTER INSERT OR UPDATE OR DELETE ON public.day_close_collector FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_receipt_flag AFTER INSERT OR UPDATE OR DELETE ON public.receipt_flag FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.day_close_box ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.day_close_collector ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.receipt_flag ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.day_close_box, public.day_close_collector, public.receipt_flag FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.receipt_flag_guard() FROM PUBLIC, anon, authenticated;
