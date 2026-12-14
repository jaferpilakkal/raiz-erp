CREATE TYPE "public"."book_account_type" AS ENUM('cash', 'bank', 'petty_cash', 'waiting', 'to_check', 'owed_to', 'owed_by', 'own', 'income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."book_entry_kind" AS ENUM('expense', 'pay_bill', 'transfer', 'to_person', 'repay_person', 'deposit_paid', 'deposit_return', 'paid_for_other', 'other_income', 'receive_owed', 'from_person', 'deposit_back', 'deposit_taken', 'settle', 'bill', 'income_later', 'person_paid', 'bank_charge', 'bank_interest', 'adjustment', 'reversal', 'opening', 'fee', 'fee_cancel', 'refund', 'account_choice', 'cash_difference', 'paid_by_other', 'transfer_in', 'salary', 'advance');--> statement-breakpoint
CREATE TYPE "public"."book_party_kind" AS ENUM('outside', 'director', 'staff', 'institution');--> statement-breakpoint
CREATE TABLE "book_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"type" "book_account_type" NOT NULL,
	"key" text,
	"name" text NOT NULL,
	"by_item" boolean DEFAULT false NOT NULL,
	"holder" text,
	"sort" smallint DEFAULT 1000 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_account_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "book_account_key" UNIQUE("institution_id","key"),
	CONSTRAINT "book_account_named" CHECK (nullif(trim("book_account"."name"), '') is not null),
	CONSTRAINT "book_account_holder" CHECK (("book_account"."type" = 'petty_cash') = ("book_account"."holder" is not null)),
	CONSTRAINT "book_account_cash" CHECK (("book_account"."type" = 'cash') = ("book_account"."key" is not distinct from 'cash'))
);
--> statement-breakpoint
CREATE TABLE "book_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"kind" "book_entry_kind" NOT NULL,
	"entry_date" date NOT NULL,
	"late" boolean DEFAULT false NOT NULL,
	"what" text NOT NULL,
	"party_id" uuid,
	"purchased_from" text,
	"note" text,
	"before_vat_fils" bigint,
	"vat_fils" bigint,
	"deduction_fils" bigint,
	"deduction_reason" text,
	"extra_fils" bigint,
	"extra_reason" text,
	"bill_path" text,
	"payment_id" uuid,
	"refund_id" uuid,
	"reverses_id" uuid,
	"pair_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_entry_reverses_id_unique" UNIQUE("reverses_id"),
	CONSTRAINT "book_entry_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "book_entry_what" CHECK (nullif(trim("book_entry"."what"), '') is not null),
	CONSTRAINT "book_entry_reversal" CHECK (("book_entry"."kind" = 'reversal') = ("book_entry"."reverses_id" is not null)),
	CONSTRAINT "book_entry_source" CHECK (case
        when "book_entry"."kind" in ('fee', 'fee_cancel') then "book_entry"."payment_id" is not null and "book_entry"."refund_id" is null
        when "book_entry"."kind" = 'refund' then "book_entry"."refund_id" is not null and "book_entry"."payment_id" is null
        when "book_entry"."kind" = 'account_choice' then ("book_entry"."payment_id" is null) <> ("book_entry"."refund_id" is null)
        else "book_entry"."payment_id" is null and "book_entry"."refund_id" is null
      end),
	CONSTRAINT "book_entry_note" CHECK ("book_entry"."kind" <> 'adjustment' or nullif(trim("book_entry"."note"), '') is not null),
	CONSTRAINT "book_entry_bill" CHECK (num_nonnulls("book_entry"."before_vat_fils", "book_entry"."vat_fils", "book_entry"."deduction_fils", "book_entry"."extra_fils") in (0, 4)
        and ("book_entry"."before_vat_fils" is null or ("book_entry"."before_vat_fils" > 0 and "book_entry"."vat_fils" >= 0 and "book_entry"."deduction_fils" >= 0 and "book_entry"."extra_fils" >= 0))),
	CONSTRAINT "book_entry_bill_reasons" CHECK ((coalesce("book_entry"."deduction_fils", 0) > 0) = ("book_entry"."deduction_reason" is not null)
        and (coalesce("book_entry"."extra_fils", 0) > 0) = ("book_entry"."extra_reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "book_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"party_id" uuid,
	"side" smallint NOT NULL,
	"what" text NOT NULL,
	"opened_on" date NOT NULL,
	"due_on" date,
	"reference" text,
	"note" text,
	"payment_id" uuid,
	"refund_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_item_id_account" UNIQUE("id","account_id","institution_id"),
	CONSTRAINT "book_item_side" CHECK ("book_item"."side" in (1, -1)),
	CONSTRAINT "book_item_what" CHECK (nullif(trim("book_item"."what"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "book_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"item_id" uuid,
	"amount_fils" bigint NOT NULL,
	CONSTRAINT "book_line_amount" CHECK ("book_line"."amount_fils" <> 0)
);
--> statement-breakpoint
CREATE TABLE "book_party" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"kind" "book_party_kind" NOT NULL,
	"name" text,
	"user_id" uuid,
	"other_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_party_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "book_party_user" UNIQUE("institution_id","user_id"),
	CONSTRAINT "book_party_other" UNIQUE("institution_id","other_id"),
	CONSTRAINT "book_party_who" CHECK (case "book_party"."kind"
        when 'staff' then "book_party"."user_id" is not null and "book_party"."other_id" is null and "book_party"."name" is null
        when 'institution' then "book_party"."other_id" is not null and "book_party"."other_id" <> "book_party"."institution_id" and "book_party"."user_id" is null and "book_party"."name" is null
        else nullif(trim("book_party"."name"), '') is not null and "book_party"."user_id" is null and "book_party"."other_id" is null
      end)
);
--> statement-breakpoint
CREATE TABLE "books" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"go_live" date NOT NULL,
	"started_by" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "books_institution_id_unique" UNIQUE("institution_id")
);
--> statement-breakpoint
CREATE TABLE "day_close" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"day" date NOT NULL,
	"closed_by" uuid NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "day_close_once" UNIQUE("institution_id","day")
);
--> statement-breakpoint
CREATE TABLE "month_close" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"month" date NOT NULL,
	"closed_by" uuid NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "month_close_once" UNIQUE("institution_id","month"),
	CONSTRAINT "month_close_first_day" CHECK (extract(day from "month_close"."month") = 1)
);
--> statement-breakpoint
-- before the foreign keys that need them (drizzle-kit writes them last)
ALTER TABLE "payment" ADD CONSTRAINT "payment_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "refund" ADD CONSTRAINT "refund_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "book_account" ADD CONSTRAINT "book_account_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_party_fk" FOREIGN KEY ("party_id","institution_id") REFERENCES "public"."book_party"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_payment_fk" FOREIGN KEY ("payment_id","institution_id") REFERENCES "public"."payment"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_refund_fk" FOREIGN KEY ("refund_id","institution_id") REFERENCES "public"."refund"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry" ADD CONSTRAINT "book_entry_reverses_fk" FOREIGN KEY ("reverses_id","institution_id") REFERENCES "public"."book_entry"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_item" ADD CONSTRAINT "book_item_account_fk" FOREIGN KEY ("account_id","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_item" ADD CONSTRAINT "book_item_party_fk" FOREIGN KEY ("party_id","institution_id") REFERENCES "public"."book_party"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_item" ADD CONSTRAINT "book_item_payment_fk" FOREIGN KEY ("payment_id","institution_id") REFERENCES "public"."payment"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_item" ADD CONSTRAINT "book_item_refund_fk" FOREIGN KEY ("refund_id","institution_id") REFERENCES "public"."refund"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_line" ADD CONSTRAINT "book_line_entry_fk" FOREIGN KEY ("entry_id","institution_id") REFERENCES "public"."book_entry"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_line" ADD CONSTRAINT "book_line_account_fk" FOREIGN KEY ("account_id","institution_id") REFERENCES "public"."book_account"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_line" ADD CONSTRAINT "book_line_item_fk" FOREIGN KEY ("item_id","account_id","institution_id") REFERENCES "public"."book_item"("id","account_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_party" ADD CONSTRAINT "book_party_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_party" ADD CONSTRAINT "book_party_user_id_user_profile_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_party" ADD CONSTRAINT "book_party_other_id_institution_id_fk" FOREIGN KEY ("other_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_started_by_user_profile_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_close" ADD CONSTRAINT "day_close_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "day_close" ADD CONSTRAINT "day_close_closed_by_user_profile_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_close" ADD CONSTRAINT "month_close_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_close" ADD CONSTRAINT "month_close_closed_by_user_profile_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "book_account_name" ON "book_account" USING btree ("institution_id",lower("name"));--> statement-breakpoint
CREATE INDEX "book_entry_institution_date" ON "book_entry" USING btree ("institution_id","entry_date");--> statement-breakpoint
CREATE INDEX "book_entry_pair" ON "book_entry" USING btree ("pair_id");--> statement-breakpoint
CREATE UNIQUE INDEX "book_entry_payment_once" ON "book_entry" USING btree ("payment_id","kind") WHERE "book_entry"."payment_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "book_entry_refund_once" ON "book_entry" USING btree ("refund_id","kind") WHERE "book_entry"."refund_id" is not null;--> statement-breakpoint
CREATE INDEX "book_item_account" ON "book_item" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "book_item_party" ON "book_item" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "book_item_payment" ON "book_item" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "book_item_refund" ON "book_item" USING btree ("refund_id");--> statement-breakpoint
CREATE INDEX "book_line_entry" ON "book_line" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "book_line_account" ON "book_line" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "book_line_item" ON "book_line" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "book_party_name" ON "book_party" USING btree ("institution_id",lower("name"));--> statement-breakpoint
-- Hand-written from here (plan M17, decision 2). Every refusal's message is a name the workflows turn into a sentence.

-- The accounts Raiz itself needs (remaining-portals §2.3, §2.4), made with every institution.
CREATE FUNCTION public.book_accounts_for(p_institution uuid) RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO book_account (institution_id, type, key, name, by_item, sort)
  SELECT p_institution, type::book_account_type, key, name, by_item, n
  FROM (VALUES
    (1, 'cash', 'cash', 'Cash in hand', false),
    (2, 'waiting', 'card_waiting', 'Card waiting', true),
    (3, 'waiting', 'nomod_waiting', 'Nomod waiting', true),
    (4, 'waiting', 'cheque_waiting', 'Cheques waiting', true),
    (5, 'to_check', 'to_check', 'To check', true),
    (6, 'owed_to', 'customers', 'Owed by customers', true),
    (7, 'owed_to', 'people_owe', 'Owed by people', true),
    (8, 'owed_to', 'other_owes', 'Owed by the other institution', true),
    (9, 'owed_to', 'deposits_paid', 'Deposits paid', true),
    (10, 'owed_to', 'prepaid', 'Paid in advance', false),
    (11, 'owed_to', 'vat_reclaim', 'VAT to reclaim', false),
    (12, 'owed_by', 'bills', 'Bills owed', true),
    (13, 'owed_by', 'owe_people', 'Owed to people', true),
    (14, 'owed_by', 'deposits_held', 'Deposits held', true),
    (15, 'owed_by', 'owe_other', 'Owed to the other institution', true),
    (16, 'owed_by', 'vat_owed', 'VAT owed', false),
    (17, 'own', 'opening', 'Opening balances', false),
    (18, 'income', 'fees', 'Fees', false),
    (19, 'income', 'others', 'Others', false),
    (20, 'expense', NULL, 'Car Expenses', false),
    (21, 'expense', NULL, 'Car Fuel', false),
    (22, 'expense', NULL, 'Cleaning Items', false),
    (23, 'expense', NULL, 'Electronics - Assets', false),
    (24, 'expense', NULL, 'Finance & Banking', false),
    (25, 'expense', NULL, 'Fitout & Approval', false),
    (26, 'expense', NULL, 'Furniture - Assets', false),
    (27, 'expense', NULL, 'Marketing & Digitalization', false),
    (28, 'expense', NULL, 'Mess', false),
    (29, 'expense', NULL, 'Minor Maintenance', false),
    (30, 'expense', NULL, 'Office Items', false),
    (31, 'expense', NULL, 'PRO Charges', false),
    (32, 'expense', NULL, 'Programs', false),
    (33, 'expense', NULL, 'Refreshments', false),
    (34, 'expense', 'refund', 'Refund', false),
    (35, 'expense', 'salary', 'Salary', false),
    (36, 'expense', NULL, 'Staff Welfare', false),
    (37, 'expense', NULL, 'Store', false),
    (38, 'expense', NULL, 'Student Transportation', false),
    (39, 'expense', NULL, 'Utilities - Printer', false),
    (40, 'expense', NULL, 'Utilities - Recharges', false),
    (41, 'expense', NULL, 'Utilities - Water & Electricity', false),
    (42, 'expense', NULL, 'Rent', false),
    (43, 'expense', NULL, 'Donation', false),
    (44, 'expense', NULL, 'Miscellaneous', false),
    (2001, 'expense', 'card_fees', 'Card and Nomod fees', false),
    (2002, 'expense', 'bank_charges', 'Bank charges', false),
    (2003, 'expense', 'cash_over_short', 'Cash over/short', false)
  ) AS a (n, type, key, name, by_item)
$$;
--> statement-breakpoint
CREATE FUNCTION public.institution_book_accounts() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM book_accounts_for(NEW.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- What an account is never changes, only its name, its holder and whether it is in use.
CREATE FUNCTION public.book_account_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.institution_id, NEW.type, NEW.key, NEW.by_item)
     IS DISTINCT FROM (OLD.id, OLD.institution_id, OLD.type, OLD.key, OLD.by_item) THEN
    RAISE EXCEPTION 'books_account_fixed';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER book_account_guard BEFORE UPDATE ON public.book_account FOR EACH ROW EXECUTE FUNCTION public.book_account_guard();
--> statement-breakpoint
-- An open item keeps what it was opened as; only its note is written again.
CREATE FUNCTION public.book_item_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR to_jsonb(NEW) - 'note' IS DISTINCT FROM to_jsonb(OLD) - 'note' THEN
    RAISE EXCEPTION 'books_item_fixed';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER book_item_guard BEFORE UPDATE OR DELETE ON public.book_item FOR EACH ROW EXECUTE FUNCTION public.book_item_guard();
--> statement-breakpoint
-- The dates an entry may have. The share lock on the books row waits for a close in progress (book_close_guard), and a
-- close waits for the entries in progress: neither can miss the other. created_at is the transaction's own time, which
-- is how book_line_guard knows that a line belongs to the entry being written now.
CREATE FUNCTION public.book_entry_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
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
  NEW.created_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER book_entry_guard BEFORE INSERT ON public.book_entry FOR EACH ROW EXECUTE FUNCTION public.book_entry_guard();
--> statement-breakpoint
CREATE FUNCTION public.book_line_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_date date;
  v_created timestamptz;
  v_type book_account_type;
  v_by_item boolean;
  v_side smallint;
  v_sum numeric;
BEGIN
  SELECT entry_date, created_at INTO v_date, v_created FROM book_entry WHERE id = NEW.entry_id;
  IF v_created IS DISTINCT FROM now() THEN RAISE EXCEPTION 'books_entry_sealed'; END IF;
  SELECT type, by_item INTO v_type, v_by_item FROM book_account WHERE id = NEW.account_id;
  IF v_type IN ('cash', 'petty_cash')
     AND EXISTS (SELECT 1 FROM day_close WHERE institution_id = NEW.institution_id AND day = v_date) THEN
    RAISE EXCEPTION 'books_day_closed';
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
CREATE TRIGGER book_line_guard BEFORE INSERT ON public.book_line FOR EACH ROW EXECUTE FUNCTION public.book_line_guard();
--> statement-breakpoint
-- Checked at commit, when the entry has all its lines.
CREATE FUNCTION public.book_entry_balanced() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (SELECT count(*) < 2 OR sum(amount_fils) <> 0 FROM book_line WHERE entry_id = NEW.id) THEN
    RAISE EXCEPTION 'books_not_balanced';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER book_entry_balanced AFTER INSERT ON public.book_entry DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.book_entry_balanced();
--> statement-breakpoint
CREATE FUNCTION public.book_close_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM books WHERE institution_id = NEW.institution_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'books_not_started'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER day_close_guard BEFORE INSERT ON public.day_close FOR EACH ROW EXECUTE FUNCTION public.book_close_guard();
--> statement-breakpoint
CREATE TRIGGER month_close_guard BEFORE INSERT ON public.month_close FOR EACH ROW EXECUTE FUNCTION public.book_close_guard();
--> statement-breakpoint
-- Insert-only, as Fee collection's money rows (ADR-026); both functions are M12's.
CREATE TRIGGER books_no_change BEFORE UPDATE OR DELETE ON public.books FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER book_entry_no_change BEFORE UPDATE OR DELETE ON public.book_entry FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER book_line_no_change BEFORE UPDATE OR DELETE ON public.book_line FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER day_close_no_change BEFORE UPDATE OR DELETE ON public.day_close FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER month_close_no_change BEFORE UPDATE OR DELETE ON public.month_close FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER books_no_truncate BEFORE TRUNCATE ON public.books FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER book_item_no_truncate BEFORE TRUNCATE ON public.book_item FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER book_entry_no_truncate BEFORE TRUNCATE ON public.book_entry FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER book_line_no_truncate BEFORE TRUNCATE ON public.book_line FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER day_close_no_truncate BEFORE TRUNCATE ON public.day_close FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER month_close_no_truncate BEFORE TRUNCATE ON public.month_close FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_books AFTER INSERT OR UPDATE OR DELETE ON public.books FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_book_account AFTER INSERT OR UPDATE OR DELETE ON public.book_account FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_book_party AFTER INSERT OR UPDATE OR DELETE ON public.book_party FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_book_item AFTER INSERT OR UPDATE OR DELETE ON public.book_item FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_book_entry AFTER INSERT OR UPDATE OR DELETE ON public.book_entry FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_book_line AFTER INSERT OR UPDATE OR DELETE ON public.book_line FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_day_close AFTER INSERT OR UPDATE OR DELETE ON public.day_close FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_month_close AFTER INSERT OR UPDATE OR DELETE ON public.month_close FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.book_account ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.book_party ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.book_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.book_entry ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.book_line ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.day_close ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.month_close ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.books, public.book_account, public.book_party, public.book_item, public.book_entry, public.book_line, public.day_close, public.month_close FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.book_accounts_for(uuid), public.institution_book_accounts(), public.book_account_guard(), public.book_item_guard(), public.book_entry_guard(), public.book_line_guard(), public.book_entry_balanced(), public.book_close_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER institution_book_accounts AFTER INSERT ON public.institution FOR EACH ROW EXECUTE FUNCTION public.institution_book_accounts();
--> statement-breakpoint
SELECT public.book_accounts_for(id) FROM public.institution;
