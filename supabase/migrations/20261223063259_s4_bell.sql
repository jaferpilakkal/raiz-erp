ALTER TYPE "public"."email_kind" ADD VALUE 'month_reminder';--> statement-breakpoint
CREATE TABLE "family_bell_read" (
	"family_id" uuid PRIMARY KEY NOT NULL,
	"read_to" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_family";--> statement-breakpoint
ALTER TABLE "email_send" ADD COLUMN "month" date;--> statement-breakpoint
ALTER TABLE "family_bell_read" ADD CONSTRAINT "family_bell_read_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_send_month_once" ON "email_send" USING btree ("family_id","month","to_address") WHERE "email_send"."month" is not null and "email_send"."status" = 'sent';--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_month" CHECK (("email_send"."month" is not null) = ("email_send"."kind"::text = 'month_reminder'));--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_family" CHECK ("email_send"."family_id" is not null or "email_send"."kind"::text not in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'absence', 'leave_answered', 'transport_answered', 'family_invite', 'family_password', 'family_answered', 'month_reminder')) NOT VALID;
-- Hand-written from here (keep when this file is generated again).
-- `email_send_family` is NOT VALID again: mails from before stage 4 name no family.
-- The family's read mark is not audited, as `bell_read` is not: a page read is no record. RLS on with no policy, and
-- the Data API exposes nothing (as every table since M1).
ALTER TABLE public.family_bell_read ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.family_bell_read FROM anon, authenticated;
