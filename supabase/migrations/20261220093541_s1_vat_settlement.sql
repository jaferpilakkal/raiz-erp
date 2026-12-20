ALTER TYPE "public"."book_entry_kind" ADD VALUE 'vat_paid' BEFORE 'adjustment';--> statement-breakpoint
ALTER TYPE "public"."book_entry_kind" ADD VALUE 'vat_refunded' BEFORE 'adjustment';--> statement-breakpoint
CREATE TABLE "vat_settled_month" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"month" date NOT NULL,
	"entry_id" uuid NOT NULL,
	"freed_by" uuid
);
--> statement-breakpoint
ALTER TABLE "vat_settled_month" ADD CONSTRAINT "vat_settled_month_closed_fk" FOREIGN KEY ("institution_id","month") REFERENCES "public"."month_close"("institution_id","month") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vat_settled_month" ADD CONSTRAINT "vat_settled_month_entry_fk" FOREIGN KEY ("entry_id","institution_id") REFERENCES "public"."book_entry"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vat_settled_month" ADD CONSTRAINT "vat_settled_month_freed_fk" FOREIGN KEY ("freed_by","institution_id") REFERENCES "public"."book_entry"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vat_settled_month_once" ON "vat_settled_month" USING btree ("institution_id","month") WHERE "vat_settled_month"."freed_by" is null;--> statement-breakpoint
CREATE INDEX "vat_settled_month_entry" ON "vat_settled_month" USING btree ("entry_id");--> statement-breakpoint
-- A month stays with the entry that settled it; a reversal of that entry frees it, once.
CREATE FUNCTION public.vat_month_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_kind text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT kind::text INTO v_kind FROM book_entry WHERE id = NEW.entry_id;
    IF NEW.freed_by IS NOT NULL OR v_kind NOT IN ('vat_paid', 'vat_refunded') THEN
      RAISE EXCEPTION 'vat_month_fixed';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' OR OLD.freed_by IS NOT NULL
     OR to_jsonb(NEW) - 'freed_by' IS DISTINCT FROM to_jsonb(OLD) - 'freed_by'
     OR NOT EXISTS (SELECT 1 FROM book_entry WHERE id = NEW.freed_by AND reverses_id = OLD.entry_id) THEN
    RAISE EXCEPTION 'vat_month_fixed';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER vat_month_guard BEFORE INSERT OR UPDATE OR DELETE ON public.vat_settled_month FOR EACH ROW EXECUTE FUNCTION public.vat_month_guard();
--> statement-breakpoint
CREATE TRIGGER vat_settled_month_no_truncate BEFORE TRUNCATE ON public.vat_settled_month FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_vat_settled_month AFTER INSERT OR UPDATE OR DELETE ON public.vat_settled_month FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.vat_settled_month ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.vat_settled_month FROM anon, authenticated;
--> statement-breakpoint
-- Every institution's books get the category VAT difference: those there are now, and each new one with its accounts.
CREATE FUNCTION public.book_account_vat(p_institution uuid) RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO book_account (institution_id, type, key, name, by_item, sort)
  VALUES (p_institution, 'expense', 'vat_difference', 'VAT difference', false, 2004)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.institution_book_accounts() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM book_accounts_for(NEW.id);
  PERFORM book_account_salaries(NEW.id);
  PERFORM book_account_vat(NEW.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
SELECT public.book_account_vat(id) FROM public.institution;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.vat_month_guard(), public.book_account_vat(uuid) FROM PUBLIC, anon, authenticated;
