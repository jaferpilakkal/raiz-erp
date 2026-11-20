CREATE TYPE "public"."unlock_record" AS ENUM('application', 'enrolment', 'division', 'masters');--> statement-breakpoint
CREATE TABLE "unlock_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"record" "unlock_record" NOT NULL,
	"record_id" uuid,
	"academic_year_id" uuid,
	"section" text NOT NULL,
	CONSTRAINT "unlock_event_record_id" CHECK ("unlock_event"."record" = 'masters' or "unlock_event"."record_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "unlock_event" ADD CONSTRAINT "unlock_event_actor_user_id_user_profile_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlock_event" ADD CONSTRAINT "unlock_event_academic_year_id_academic_year_id_fk" FOREIGN KEY ("academic_year_id") REFERENCES "public"."academic_year"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "unlock_event_record_at" ON "unlock_event" USING btree ("record","record_id","at");