ALTER TABLE "enrolment" ADD COLUMN "division_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "allocated_by" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "allocated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_allocated_by_user_profile_user_id_fk" FOREIGN KEY ("allocated_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_division_fk" FOREIGN KEY ("division_id","institution_id","academic_year_id","grade_id") REFERENCES "public"."division"("id","institution_id","academic_year_id","grade_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolment_division" ON "enrolment" USING btree ("division_id");