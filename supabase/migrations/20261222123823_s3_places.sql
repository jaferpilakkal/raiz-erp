CREATE TABLE "bus_place" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"route_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	"pickup_point" text,
	"position" integer NOT NULL,
	"first_day" date NOT NULL,
	"last_day" date,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "bus_place_days" CHECK ("bus_place"."first_day" <= "bus_place"."last_day")
);
--> statement-breakpoint
CREATE TABLE "transport_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"summary" text NOT NULL,
	"reason" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bus_place" ADD CONSTRAINT "bus_place_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_place" ADD CONSTRAINT "bus_place_route_fk" FOREIGN KEY ("route_id","institution_id") REFERENCES "public"."bus_route"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_place" ADD CONSTRAINT "bus_place_area_fk" FOREIGN KEY ("area_id","institution_id") REFERENCES "public"."area"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_note" ADD CONSTRAINT "transport_note_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transport_note" ADD CONSTRAINT "transport_note_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bus_place_route" ON "bus_place" USING btree ("route_id");--> statement-breakpoint
CREATE INDEX "transport_note_enrolment_created" ON "transport_note" USING btree ("enrolment_id","created_at");--> statement-breakpoint
-- One place for each enrolment and day (hand-written: drizzle has no exclusion constraint; btree_gist is s1_years').
ALTER TABLE public.bus_place ADD CONSTRAINT bus_place_one
  EXCLUDE USING gist (enrolment_id WITH =, daterange(first_day, last_day, '[]') WITH &&) WHERE (cancelled_at IS NULL);--> statement-breakpoint
-- A place is ended or cancelled, never deleted; what happened never changes.
CREATE TRIGGER bus_place_no_delete BEFORE DELETE ON public.bus_place FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER bus_place_no_truncate BEFORE TRUNCATE ON public.bus_place FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus_place AFTER INSERT OR UPDATE OR DELETE ON public.bus_place FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus_place ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER transport_note_no_change BEFORE UPDATE OR DELETE ON public.transport_note FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER transport_note_no_truncate BEFORE TRUNCATE ON public.transport_note FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_transport_note AFTER INSERT OR UPDATE OR DELETE ON public.transport_note FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.transport_note ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.bus_place, public.transport_note FROM anon, authenticated;
