ALTER TABLE "payment" ADD CONSTRAINT "payment_id_enrolment" UNIQUE("id","enrolment_id");--> statement-breakpoint
ALTER TABLE "term_entry" DROP CONSTRAINT "term_entry_payment_id_payment_id_fk";
--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_payment_fk" FOREIGN KEY ("payment_id","enrolment_id") REFERENCES "public"."payment"("id","enrolment_id") ON DELETE no action ON UPDATE no action;
