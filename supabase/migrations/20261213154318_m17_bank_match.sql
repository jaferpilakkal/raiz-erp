ALTER TABLE "book_line" ADD CONSTRAINT "book_line_id_account" UNIQUE("id","account_id");--> statement-breakpoint
CREATE TABLE "bank_match" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"month" date NOT NULL,
	"statement_fils" bigint,
	"finished_by" uuid,
	"finished_at" timestamp with time zone,
	CONSTRAINT "bank_match_once" UNIQUE("account_id","month"),
	CONSTRAINT "bank_match_id_account" UNIQUE("id","account_id","institution_id"),
	CONSTRAINT "bank_match_first_day" CHECK (extract(day from "bank_match"."month") = 1),
	CONSTRAINT "bank_match_finished" CHECK (num_nonnulls("bank_match"."statement_fils", "bank_match"."finished_by", "bank_match"."finished_at") in (0, 3))
);
--> statement-breakpoint
CREATE TABLE "bank_match_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	CONSTRAINT "bank_match_line_line_id_unique" UNIQUE("line_id")
);
--> statement-breakpoint
ALTER TABLE "bank_match" ADD CONSTRAINT "bank_match_finished_by_user_profile_user_id_fk" FOREIGN KEY ("finished_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_match" ADD CONSTRAINT "bank_match_account_fk" FOREIGN KEY ("account_id","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_match_line" ADD CONSTRAINT "bank_match_line_match_fk" FOREIGN KEY ("match_id","account_id","institution_id") REFERENCES "public"."bank_match"("id","account_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_match_line" ADD CONSTRAINT "bank_match_line_line_fk" FOREIGN KEY ("line_id","account_id") REFERENCES "public"."book_line"("id","account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_match_line_match" ON "bank_match_line" USING btree ("match_id");
--> statement-breakpoint
-- A match changes until it is finished, its account and month never.
CREATE FUNCTION public.bank_match_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.finished_at IS NOT NULL
     OR (NEW.id, NEW.institution_id, NEW.account_id, NEW.month)
        IS DISTINCT FROM (OLD.id, OLD.institution_id, OLD.account_id, OLD.month) THEN
    RAISE EXCEPTION 'books_match_finished';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER bank_match_guard BEFORE UPDATE OR DELETE ON public.bank_match FOR EACH ROW EXECUTE FUNCTION public.bank_match_guard();
--> statement-breakpoint
-- A tick comes and goes until its match is finished; the share lock waits for a finish in progress.
CREATE FUNCTION public.bank_match_line_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_finished timestamptz;
BEGIN
  SELECT finished_at INTO v_finished FROM bank_match WHERE id = coalesce(NEW.match_id, OLD.match_id) FOR SHARE;
  IF TG_OP = 'UPDATE' OR v_finished IS NOT NULL THEN RAISE EXCEPTION 'books_match_finished'; END IF;
  RETURN coalesce(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER bank_match_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.bank_match_line FOR EACH ROW EXECUTE FUNCTION public.bank_match_line_guard();
--> statement-breakpoint
CREATE TRIGGER bank_match_no_truncate BEFORE TRUNCATE ON public.bank_match FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER bank_match_line_no_truncate BEFORE TRUNCATE ON public.bank_match_line FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bank_match AFTER INSERT OR UPDATE OR DELETE ON public.bank_match FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_bank_match_line AFTER INSERT OR UPDATE OR DELETE ON public.bank_match_line FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bank_match ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.bank_match_line ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.bank_match, public.bank_match_line FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.bank_match_guard(), public.bank_match_line_guard() FROM PUBLIC, anon, authenticated;
