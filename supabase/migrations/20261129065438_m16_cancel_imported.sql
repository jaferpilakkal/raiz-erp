ALTER TABLE "payment" DROP CONSTRAINT "payment_cancelled_together";--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_cancelled_together" CHECK (("payment"."cancelled_at" is null and "payment"."cancelled_by" is null and "payment"."cancel_reason" is null and "payment"."credit_note_no" is null)
        or ("payment"."cancelled_at" is not null and "payment"."cancelled_by" is not null and "payment"."cancel_reason" is not null
          and ("payment"."credit_note_no" is not null) <> "payment"."imported"));