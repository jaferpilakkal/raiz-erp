ALTER TYPE "public"."book_entry_kind" ADD VALUE 'from_supplier' BEFORE 'deposit_paid';--> statement-breakpoint
CREATE TABLE "book_entry_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"checked_by" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_entry_check_entry_id_unique" UNIQUE("entry_id")
);
--> statement-breakpoint
DROP INDEX "book_account_name";--> statement-breakpoint
ALTER TABLE "book_entry" ADD COLUMN "by_other" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "book_entry_check" ADD CONSTRAINT "book_entry_check_checked_by_user_profile_user_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entry_check" ADD CONSTRAINT "book_entry_check_entry_fk" FOREIGN KEY ("entry_id","institution_id") REFERENCES "public"."book_entry"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "book_account_name" ON "book_account" USING btree ("institution_id",(case "type" when 'income' then 1 when 'expense' then 2 else 0 end),lower("name"));
--> statement-breakpoint
-- Hand-written from here. A look at what the other institution entered is kept for good, as the entry it is about.
CREATE TRIGGER book_entry_check_no_change BEFORE UPDATE OR DELETE ON public.book_entry_check FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER book_entry_check_no_truncate BEFORE TRUNCATE ON public.book_entry_check FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_book_entry_check AFTER INSERT OR UPDATE OR DELETE ON public.book_entry_check FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.book_entry_check ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.book_entry_check FROM anon, authenticated;
