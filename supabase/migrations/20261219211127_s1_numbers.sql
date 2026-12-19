-- Stage 1, PR 7 (DR-23, 24, 46, 51; ADR-027's note): each institution's receipts and credit notes are numbered on their own, in
-- the series of the year the money is received in, each year from its own first number. A number once on a document is listed and
-- is never on a second one.
CREATE TABLE "issued_number" (
	"institution_id" uuid NOT NULL,
	"kind" "number_kind" NOT NULL,
	"number" text NOT NULL,
	CONSTRAINT "issued_number_pk" PRIMARY KEY("institution_id","kind","number")
);
--> statement-breakpoint
ALTER TABLE "payment" DROP CONSTRAINT "payment_credit_note_no_unique";--> statement-breakpoint
ALTER TABLE "refund" DROP CONSTRAINT "refund_credit_note_no_unique";--> statement-breakpoint
ALTER TABLE "institution" DROP CONSTRAINT "institution_receipt_no_start_range";--> statement-breakpoint
ALTER TABLE "institution" DROP CONSTRAINT "institution_credit_note_start_range";--> statement-breakpoint
DROP INDEX "payment_cancelled_imported_receipt_no";--> statement-breakpoint
DROP INDEX "payment_receipt_no_unique";--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "receipt_start" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "credit_note_start" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "issued_number" ADD CONSTRAINT "issued_number_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_receipt_no_unique" ON "payment" USING btree ("institution_id","receipt_no") WHERE not ("payment"."imported" and "payment"."cancelled_at" is not null);--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_receipt_start_range" CHECK ("academic_year"."receipt_start" between 1 and 999999);--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_credit_note_start_range" CHECK ("academic_year"."credit_note_start" between 1 and 999999);
--> statement-breakpoint
-- the first number was the institution's: it is now that of the year today is in (between two years the next, after the last the last)
UPDATE public.academic_year y
SET receipt_start = i.receipt_no_start, credit_note_start = i.credit_note_start
FROM public.institution i
WHERE y.id = (
  SELECT c.id FROM public.academic_year c, LATERAL (SELECT (now() AT TIME ZONE 'Asia/Dubai')::date AS today) d
  WHERE c.institution_id = i.id
  ORDER BY c.end_date < d.today, CASE WHEN c.end_date >= d.today THEN c.start_date END, c.start_date DESC
  LIMIT 1
);
--> statement-breakpoint
ALTER TABLE "institution" DROP COLUMN "receipt_no_start";--> statement-breakpoint
ALTER TABLE "institution" DROP COLUMN "credit_note_start";--> statement-breakpoint
DROP TRIGGER payment_own_receipt_no ON public.payment;
--> statement-breakpoint
DROP FUNCTION public.payment_own_receipt_no();
--> statement-breakpoint
-- the numbers already on documents; two documents with one number would stop the migration here
INSERT INTO public.issued_number (institution_id, kind, number)
SELECT institution_id, 'receipt'::public.number_kind, receipt_no FROM public.payment
UNION
SELECT institution_id, 'credit_note'::public.number_kind, credit_note_no FROM public.payment WHERE credit_note_no IS NOT NULL
UNION ALL
SELECT institution_id, 'credit_note'::public.number_kind, credit_note_no FROM public.refund;
--> statement-breakpoint
-- A receipt of ours and every credit note take a number nobody has. A payment carried over from the sheet may come in again
-- with the number of the cancelled one it corrects (M16 Q8 A); payment_receipt_no_unique refuses its number while one stands.
CREATE FUNCTION public.number_issued() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_ARGV[0] = 'credit_note' THEN
    INSERT INTO public.issued_number VALUES (NEW.institution_id, 'credit_note', NEW.credit_note_no);
  ELSIF NEW.imported THEN
    INSERT INTO public.issued_number VALUES (NEW.institution_id, 'receipt', NEW.receipt_no) ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.issued_number VALUES (NEW.institution_id, 'receipt', NEW.receipt_no);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.number_issued() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER payment_receipt_issued AFTER INSERT ON public.payment FOR EACH ROW EXECUTE FUNCTION public.number_issued('receipt');
--> statement-breakpoint
CREATE TRIGGER payment_credit_note_issued AFTER UPDATE ON public.payment FOR EACH ROW
  WHEN (OLD.credit_note_no IS NULL AND NEW.credit_note_no IS NOT NULL) EXECUTE FUNCTION public.number_issued('credit_note');
--> statement-breakpoint
CREATE TRIGGER refund_credit_note_issued AFTER INSERT ON public.refund FOR EACH ROW EXECUTE FUNCTION public.number_issued('credit_note');
--> statement-breakpoint
CREATE TRIGGER issued_number_no_change BEFORE UPDATE OR DELETE ON public.issued_number FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER issued_number_no_truncate BEFORE TRUNCATE ON public.issued_number FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_issued_number AFTER INSERT OR UPDATE OR DELETE ON public.issued_number FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.issued_number ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.issued_number FROM anon, authenticated;
