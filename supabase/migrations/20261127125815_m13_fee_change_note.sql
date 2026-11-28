CREATE TABLE "fee_change_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"fee_plan_version" integer NOT NULL,
	"summary" text NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fee_change_note" ADD CONSTRAINT "fee_change_note_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_change_note" ADD CONSTRAINT "fee_change_note_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fee_change_note_enrolment_created" ON "fee_change_note" USING btree ("enrolment_id","created_at");--> statement-breakpoint
-- Insert-only like the other money rows (ADR-026): a correction is a new row. money_row_immutable and
-- money_no_truncate come from M12.
CREATE TRIGGER fee_change_note_no_change BEFORE UPDATE OR DELETE ON public.fee_change_note FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER fee_change_note_no_truncate BEFORE TRUNCATE ON public.fee_change_note FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_fee_change_note AFTER INSERT OR UPDATE OR DELETE ON public.fee_change_note FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.fee_change_note ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.fee_change_note FROM anon, authenticated;
