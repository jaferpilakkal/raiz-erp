CREATE TABLE "division_timetable" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"division_id" uuid NOT NULL,
	"path" text NOT NULL,
	"file_name" text NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"replaced_at" timestamp with time zone,
	"replaced_by" uuid,
	CONSTRAINT "division_timetable_path" CHECK ("division_timetable"."path" like "division_timetable"."institution_id"::text || '/%' and "division_timetable"."path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$'),
	CONSTRAINT "division_timetable_replaced" CHECK (("division_timetable"."replaced_at" is null) = ("division_timetable"."replaced_by" is null))
);
--> statement-breakpoint
CREATE TABLE "report_card" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"term" smallint NOT NULL,
	"path" text NOT NULL,
	"file_name" text NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"replaced_at" timestamp with time zone,
	"replaced_by" uuid,
	CONSTRAINT "report_card_term" CHECK ("report_card"."term" between 1 and 3),
	CONSTRAINT "report_card_path" CHECK ("report_card"."path" like "report_card"."institution_id"::text || '/%' and "report_card"."path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
	CONSTRAINT "report_card_replaced" CHECK (("report_card"."replaced_at" is null) = ("report_card"."replaced_by" is null))
);
--> statement-breakpoint
ALTER TABLE "division_timetable" ADD CONSTRAINT "division_timetable_division_fk" FOREIGN KEY ("division_id","institution_id") REFERENCES "public"."division"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_card" ADD CONSTRAINT "report_card_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "division_timetable_newest" ON "division_timetable" USING btree ("division_id") WHERE "division_timetable"."replaced_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "report_card_newest" ON "report_card" USING btree ("enrolment_id","term") WHERE "report_card"."replaced_at" is null;--> statement-breakpoint
-- A replaced file stays in the record: neither row is ever deleted (decision 8).
CREATE TRIGGER report_card_no_delete BEFORE DELETE ON public.report_card FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER report_card_no_truncate BEFORE TRUNCATE ON public.report_card FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_report_card AFTER INSERT OR UPDATE OR DELETE ON public.report_card FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.report_card ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER division_timetable_no_delete BEFORE DELETE ON public.division_timetable FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER division_timetable_no_truncate BEFORE TRUNCATE ON public.division_timetable FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_division_timetable AFTER INSERT OR UPDATE OR DELETE ON public.division_timetable FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.division_timetable ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.report_card, public.division_timetable FROM anon, authenticated;
