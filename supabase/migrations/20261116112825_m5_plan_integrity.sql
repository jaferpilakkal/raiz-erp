ALTER TABLE "fee_plan" ADD CONSTRAINT "fee_plan_id_institution_year" UNIQUE("id","institution_id","academic_year_id");--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_fee_plan_fk" FOREIGN KEY ("fee_plan_id","institution_id","academic_year_id") REFERENCES "public"."fee_plan"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_area" CHECK (("fee_plan_line"."kind" = 'transport') = ("fee_plan_line"."area_id" is not null));--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_standard" CHECK (("fee_plan_line"."kind" = 'adhoc') = ("fee_plan_line"."standard_amount" is null));
