CREATE TYPE "public"."circular_readers" AS ENUM('parents', 'teachers');--> statement-breakpoint
CREATE TYPE "public"."circular_sender" AS ENUM('academic', 'management');--> statement-breakpoint
ALTER TYPE "public"."unlock_record" ADD VALUE 'circular';--> statement-breakpoint
CREATE TABLE "circular" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"readers" "circular_readers" NOT NULL,
	"sender" "circular_sender" NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"path" text,
	"file_name" text,
	"link" text,
	"posted_by" uuid NOT NULL,
	"posted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"withdrawn_by" uuid,
	CONSTRAINT "circular_audience_key" UNIQUE("id","institution_id","academic_year_id","readers"),
	CONSTRAINT "circular_title" CHECK (trim("circular"."title") <> ''),
	CONSTRAINT "circular_text" CHECK (trim("circular"."text") <> ''),
	CONSTRAINT "circular_path" CHECK ("circular"."path" like "circular"."institution_id"::text || '/%' and "circular"."path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$'),
	CONSTRAINT "circular_file" CHECK (("circular"."path" is null) = ("circular"."file_name" is null)),
	CONSTRAINT "circular_link" CHECK ("circular"."link" ~ '^https?://'),
	CONSTRAINT "circular_file_or_link" CHECK ("circular"."path" is null or "circular"."link" is null),
	CONSTRAINT "circular_withdrawn" CHECK (("circular"."withdrawn_at" is null) = ("circular"."withdrawn_by" is null))
);
--> statement-breakpoint
CREATE TABLE "circular_audience" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circular_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"readers" "circular_readers" DEFAULT 'parents' NOT NULL,
	"grade_id" uuid NOT NULL,
	"division_id" uuid,
	CONSTRAINT "circular_audience_once" UNIQUE NULLS NOT DISTINCT("circular_id","grade_id","division_id"),
	CONSTRAINT "circular_audience_parents" CHECK ("circular_audience"."readers" = 'parents')
);
--> statement-breakpoint
CREATE TABLE "circular_read" (
	"circular_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "circular_read_circular_id_user_id_pk" PRIMARY KEY("circular_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "circular" ADD CONSTRAINT "circular_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circular" ADD CONSTRAINT "circular_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circular_audience" ADD CONSTRAINT "circular_audience_circular_fk" FOREIGN KEY ("circular_id","institution_id","academic_year_id","readers") REFERENCES "public"."circular"("id","institution_id","academic_year_id","readers") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circular_audience" ADD CONSTRAINT "circular_audience_grade_fk" FOREIGN KEY ("grade_id","institution_id") REFERENCES "public"."grade"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circular_audience" ADD CONSTRAINT "circular_audience_division_fk" FOREIGN KEY ("division_id","institution_id","academic_year_id","grade_id") REFERENCES "public"."division"("id","institution_id","academic_year_id","grade_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circular_read" ADD CONSTRAINT "circular_read_circular_id_circular_id_fk" FOREIGN KEY ("circular_id") REFERENCES "public"."circular"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circular_read" ADD CONSTRAINT "circular_read_user_id_user_profile_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "circular_institution" ON "circular" USING btree ("institution_id","readers","posted_at");--> statement-breakpoint
-- Withdrawn, never deleted (T5). Whom it is for may change behind the switch, so its audience rows may go; the log keeps them.
CREATE TRIGGER circular_no_delete BEFORE DELETE ON public.circular FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER circular_no_truncate BEFORE TRUNCATE ON public.circular FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_circular AFTER INSERT OR UPDATE OR DELETE ON public.circular FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_circular_audience AFTER INSERT OR UPDATE OR DELETE ON public.circular_audience FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.circular ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.circular_audience ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.circular_read ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.circular, public.circular_audience, public.circular_read FROM anon, authenticated;
