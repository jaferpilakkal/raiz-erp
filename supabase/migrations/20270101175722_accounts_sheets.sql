CREATE TABLE "book_set_aside" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"amount_fils" bigint NOT NULL,
	"from_day" date NOT NULL,
	"note" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_set_aside_amount" CHECK ("book_set_aside"."amount_fils" >= 0),
	CONSTRAINT "book_set_aside_note" CHECK (nullif(trim("book_set_aside"."note"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "day_count" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"day" date NOT NULL,
	"counted" jsonb NOT NULL,
	"sent_by" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "day_count_come" CHECK ("day_count"."day" <= ("day_count"."sent_at" at time zone 'Asia/Dubai')::date)
);
--> statement-breakpoint
ALTER TABLE "book_account" ADD COLUMN "holder_id" uuid;--> statement-breakpoint
ALTER TABLE "book_entry" ADD COLUMN "invoice_date" date;--> statement-breakpoint
ALTER TABLE "book_entry" ADD COLUMN "invoice_counts_on" date;--> statement-breakpoint
ALTER TABLE "book_set_aside" ADD CONSTRAINT "book_set_aside_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_set_aside" ADD CONSTRAINT "book_set_aside_account_fk" FOREIGN KEY ("account_id","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_count" ADD CONSTRAINT "day_count_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_count" ADD CONSTRAINT "day_count_sent_by_user_profile_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_set_aside_from" ON "book_set_aside" USING btree ("account_id","from_day");--> statement-breakpoint
CREATE INDEX "day_count_day" ON "day_count" USING btree ("institution_id","day");--> statement-breakpoint
ALTER TABLE "book_account" ADD CONSTRAINT "book_account_holder_fk" FOREIGN KEY ("holder_id","institution_id") REFERENCES "public"."book_party"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_account" ADD CONSTRAINT "book_account_holder_id" CHECK ("book_account"."holder_id" is null or "book_account"."type" = 'petty_cash');--> statement-breakpoint
-- Hand-written from here (ADR-066). A closed day locks everything that moves money, and an invoice counts on the first
-- day still open to it: both are decided under the lock on the books row, so no close slips in between.
CREATE OR REPLACE FUNCTION public.book_entry_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_go_live date;
BEGIN
  SELECT go_live INTO v_go_live FROM books WHERE institution_id = NEW.institution_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'books_not_started'; END IF;
  IF NEW.entry_date < v_go_live THEN RAISE EXCEPTION 'books_before_go_live'; END IF;
  IF EXISTS (SELECT 1 FROM month_close
             WHERE institution_id = NEW.institution_id AND month = date_trunc('month', NEW.entry_date)::date) THEN
    RAISE EXCEPTION 'books_month_closed';
  END IF;
  NEW.invoice_counts_on := CASE WHEN NEW.invoice_date IS NOT NULL THEN greatest(NEW.invoice_date, v_go_live,
    (SELECT (max(month) + interval '1 month')::date FROM month_close WHERE institution_id = NEW.institution_id)) END;
  NEW.created_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Whether a line changes what its day shows of money: an account that holds money or a cash difference standing for it;
-- an expense somebody paid with their own; the school's money in somebody's hand; an adjustment. A reversal does what
-- its entry did. A bill, income to collect and a month's salaries move none until they are paid. A day with such a line
-- has to be closed (`firstBusyDay`), and takes no other after that (`book_line_guard`).
CREATE FUNCTION public.book_line_moves(p_entry uuid, p_account uuid, p_item uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT a.type IN ('cash', 'petty_cash', 'bank', 'waiting', 'to_check')
    OR a.key IS NOT DISTINCT FROM 'cash_over_short'
    OR coalesce(o.kind, e.kind) IN ('expense', 'person_paid', 'adjustment')
    OR EXISTS (SELECT 1 FROM book_line l JOIN book_entry g ON g.id = l.entry_id
               WHERE l.item_id = p_item AND g.kind = 'to_person')
  FROM book_account a, book_entry e LEFT JOIN book_entry o ON o.id = e.reverses_id
  WHERE a.id = p_account AND e.id = p_entry
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.book_line_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_date date;
  v_created timestamptz;
  v_by_item boolean;
  v_side smallint;
  v_sum numeric;
BEGIN
  SELECT entry_date, created_at INTO v_date, v_created FROM book_entry WHERE id = NEW.entry_id;
  IF v_created IS DISTINCT FROM now() THEN RAISE EXCEPTION 'books_entry_sealed'; END IF;
  SELECT by_item INTO v_by_item FROM book_account WHERE id = NEW.account_id;
  IF EXISTS (SELECT 1 FROM day_close WHERE institution_id = NEW.institution_id AND day = v_date)
     AND book_line_moves(NEW.entry_id, NEW.account_id, NEW.item_id) THEN
    RAISE EXCEPTION 'books_day_closed' USING DETAIL = v_date::text;
  END IF;
  IF v_by_item AND NEW.item_id IS NULL THEN RAISE EXCEPTION 'books_item_missing'; END IF;
  IF NEW.item_id IS NOT NULL THEN
    SELECT side INTO v_side FROM book_item WHERE id = NEW.item_id FOR UPDATE; -- two payments of one bill queue here
    SELECT coalesce(sum(amount_fils), 0) INTO v_sum FROM book_line WHERE item_id = NEW.item_id;
    IF (v_sum + NEW.amount_fils) * v_side < 0 THEN RAISE EXCEPTION 'books_item_passed'; END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- What belongs to a day is written while that day is open: money set aside from it on, a count sent of it.
CREATE FUNCTION public.book_day_open_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_go_live date;
  v_day date := CASE TG_TABLE_NAME WHEN 'day_count' THEN to_jsonb(NEW) ->> 'day' ELSE to_jsonb(NEW) ->> 'from_day' END;
BEGIN
  SELECT go_live INTO v_go_live FROM books WHERE institution_id = NEW.institution_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'books_not_started'; END IF;
  IF v_day < v_go_live THEN RAISE EXCEPTION 'books_before_go_live'; END IF;
  IF EXISTS (SELECT 1 FROM day_close WHERE institution_id = NEW.institution_id AND day = v_day) THEN
    RAISE EXCEPTION 'books_day_closed' USING DETAIL = v_day::text;
  END IF;
  IF TG_TABLE_NAME = 'book_set_aside' THEN
    IF (SELECT type FROM book_account WHERE id = NEW.account_id) NOT IN ('cash', 'bank') THEN
      RAISE EXCEPTION 'books_account_fixed';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER book_set_aside_guard BEFORE INSERT ON public.book_set_aside FOR EACH ROW EXECUTE FUNCTION public.book_day_open_guard();
--> statement-breakpoint
CREATE TRIGGER day_count_guard BEFORE INSERT ON public.day_count FOR EACH ROW EXECUTE FUNCTION public.book_day_open_guard();
--> statement-breakpoint
CREATE TRIGGER book_set_aside_no_change BEFORE UPDATE OR DELETE ON public.book_set_aside FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER day_count_no_change BEFORE UPDATE OR DELETE ON public.day_count FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER book_set_aside_no_truncate BEFORE TRUNCATE ON public.book_set_aside FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER day_count_no_truncate BEFORE TRUNCATE ON public.day_count FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_book_set_aside AFTER INSERT OR UPDATE OR DELETE ON public.book_set_aside FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_day_count AFTER INSERT OR UPDATE OR DELETE ON public.day_count FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.book_set_aside ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.day_count ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.book_set_aside, public.day_count FROM anon, authenticated;
--> statement-breakpoint
-- The built-in accounts in the words accounting software has, for each new institution: only a name nobody has changed,
-- and never onto one that is taken. The keys stay, so no posting notices. The institutions there are now keep their
-- names: a migration that rewrites rows is asked of the owner on its own (docs/workflow.md §11.5).
CREATE FUNCTION public.book_account_names(p_institution uuid) RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  UPDATE book_account a SET name = n.name
  FROM (VALUES
    ('card_waiting', 'Card waiting', 'POS'),
    ('nomod_waiting', 'Nomod waiting', 'Nomod'),
    ('cheque_waiting', 'Cheques waiting', 'Cheques'),
    ('to_check', 'To check', 'Unmatched'),
    ('customers', 'Owed by customers', 'Customers'),
    ('people_owe', 'Owed by people', 'Advances to people'),
    ('other_owes', 'Owed by the other institution', 'Due from the other institution'),
    ('prepaid', 'Paid in advance', 'Prepaid expenses'),
    ('vat_reclaim', 'VAT to reclaim', 'VAT receivable'),
    ('bills', 'Bills owed', 'Bills payable'),
    ('owe_people', 'Owed to people', 'People to repay'),
    ('owe_other', 'Owed to the other institution', 'Due to the other institution'),
    ('vat_owed', 'VAT owed', 'VAT payable'),
    ('salaries_to_pay', 'Salaries to pay', 'Salaries payable'),
    ('opening', 'Opening balances', 'Opening equity'),
    ('card_fees', 'Card and Nomod fees', 'POS & Nomod charges')
  ) AS n (key, old, name)
  WHERE a.institution_id = p_institution AND a.key = n.key AND a.name = n.old
    AND NOT EXISTS (SELECT 1 FROM book_account x WHERE x.institution_id = p_institution AND lower(x.name) = lower(n.name))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.institution_book_accounts() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM book_accounts_for(NEW.id);
  PERFORM book_account_salaries(NEW.id);
  PERFORM book_account_vat(NEW.id);
  PERFORM book_account_names(NEW.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.book_line_moves(uuid, uuid, uuid), public.book_day_open_guard(), public.book_account_names(uuid) FROM PUBLIC, anon, authenticated;
