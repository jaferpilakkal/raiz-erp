CREATE TABLE "family_circular_read" (
	"circular_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_circular_read_circular_id_family_id_pk" PRIMARY KEY("circular_id","family_id")
);
--> statement-breakpoint
ALTER TABLE "transport_note" DROP CONSTRAINT "transport_note_created_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "family_circular_read" ADD CONSTRAINT "family_circular_read_circular_id_circular_id_fk" FOREIGN KEY ("circular_id") REFERENCES "public"."circular"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_circular_read" ADD CONSTRAINT "family_circular_read_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written from here (keep when this file is generated again).
-- The family's read mark is not audited, as `circular_read` is not: a page read is no record. RLS on with no policy, and
-- the Data API exposes nothing (as every table since M1).
ALTER TABLE public.family_circular_read ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.family_circular_read FROM anon, authenticated;
