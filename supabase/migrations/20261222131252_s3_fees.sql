CREATE TYPE "public"."transport_check" AS ENUM('address', 'next_year');--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "transport_check" "transport_check";--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "transport_check_on" date;--> statement-breakpoint
ALTER TABLE "transport_note" ADD COLUMN "follows" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_transport_check" CHECK (("enrolment"."transport_check" is null) = ("enrolment"."transport_check_on" is null));