CREATE TYPE "public"."bus_crew_role" AS ENUM('driver', 'supervisor');--> statement-breakpoint
CREATE TABLE "bus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"plate" text NOT NULL,
	"seats" smallint NOT NULL,
	"mulkiyah_path" text,
	"mulkiyah_name" text,
	"photo1_path" text,
	"photo1_name" text,
	"photo2_path" text,
	"photo2_name" text,
	"morning_from" time,
	"morning_to" time,
	"afternoon_from" time,
	"afternoon_to" time,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "bus_named" CHECK (trim("bus"."number") <> '' and trim("bus"."plate") <> ''),
	CONSTRAINT "bus_seats" CHECK ("bus"."seats" between 1 and 100),
	CONSTRAINT "bus_mulkiyah" CHECK (("bus"."mulkiyah_path" is null) = ("bus"."mulkiyah_name" is null) and coalesce("bus"."mulkiyah_path" like "bus"."id"::text || '/%' and "bus"."mulkiyah_path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$', true)),
	CONSTRAINT "bus_photo1" CHECK (("bus"."photo1_path" is null) = ("bus"."photo1_name" is null) and coalesce("bus"."photo1_path" like "bus"."id"::text || '/%' and "bus"."photo1_path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$', true)),
	CONSTRAINT "bus_photo2" CHECK (("bus"."photo2_path" is null) = ("bus"."photo2_name" is null) and coalesce("bus"."photo2_path" like "bus"."id"::text || '/%' and "bus"."photo2_path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$', true)),
	CONSTRAINT "bus_morning" CHECK (("bus"."morning_from" is null) = ("bus"."morning_to" is null) and coalesce("bus"."morning_from" < "bus"."morning_to", true)),
	CONSTRAINT "bus_afternoon" CHECK (("bus"."afternoon_from" is null) = ("bus"."afternoon_to" is null) and coalesce("bus"."afternoon_from" < "bus"."afternoon_to", true)),
	CONSTRAINT "bus_removed" CHECK (("bus"."removed_at" is null) = ("bus"."removed_by" is null))
);
--> statement-breakpoint
CREATE TABLE "bus_crew" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" "bus_crew_role" NOT NULL,
	"full_name" text NOT NULL,
	"mobile" text NOT NULL,
	"staff_id" uuid,
	"licence_path" text,
	"licence_name" text,
	"emirates_id_path" text,
	"emirates_id_name" text,
	"photo_path" text,
	"photo_name" text,
	CONSTRAINT "bus_crew_id_role" UNIQUE("id","role"),
	CONSTRAINT "bus_crew_named" CHECK (trim("bus_crew"."full_name") <> '' and trim("bus_crew"."mobile") <> ''),
	CONSTRAINT "bus_crew_licence" CHECK (("bus_crew"."licence_path" is null) = ("bus_crew"."licence_name" is null) and coalesce("bus_crew"."licence_path" like "bus_crew"."id"::text || '/%' and "bus_crew"."licence_path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$', true)),
	CONSTRAINT "bus_crew_emirates_id" CHECK (("bus_crew"."emirates_id_path" is null) = ("bus_crew"."emirates_id_name" is null) and coalesce("bus_crew"."emirates_id_path" like "bus_crew"."id"::text || '/%' and "bus_crew"."emirates_id_path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$', true)),
	CONSTRAINT "bus_crew_photo" CHECK (("bus_crew"."photo_path" is null) = ("bus_crew"."photo_name" is null) and coalesce("bus_crew"."photo_path" like "bus_crew"."id"::text || '/%' and "bus_crew"."photo_path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$', true)),
	CONSTRAINT "bus_crew_papers" CHECK (case when "bus_crew"."role" = 'driver' then "bus_crew"."photo_path" is null else num_nonnulls("bus_crew"."licence_path", "bus_crew"."emirates_id_path") = 0 end)
);
--> statement-breakpoint
CREATE TABLE "bus_crew_turn" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bus_id" uuid NOT NULL,
	"crew_id" uuid NOT NULL,
	"role" "bus_crew_role" NOT NULL,
	"from_day" date NOT NULL,
	"until_day" date,
	CONSTRAINT "bus_crew_turn_days" CHECK ("bus_crew_turn"."from_day" <= "bus_crew_turn"."until_day")
);
--> statement-breakpoint
CREATE TABLE "bus_institution" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bus_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "bus_institution_once" UNIQUE("bus_id","institution_id")
);
--> statement-breakpoint
CREATE TABLE "bus_route" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"bus_id" uuid NOT NULL,
	"name" text NOT NULL,
	"trip" smallint DEFAULT 1 NOT NULL,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "bus_route_id_institution" UNIQUE("id","institution_id"),
	CONSTRAINT "bus_route_named" CHECK (trim("bus_route"."name") <> ''),
	CONSTRAINT "bus_route_trip" CHECK ("bus_route"."trip" in (1, 2)),
	CONSTRAINT "bus_route_removed" CHECK (("bus_route"."removed_at" is null) = ("bus_route"."removed_by" is null))
);
--> statement-breakpoint
CREATE TABLE "bus_route_area" (
	"route_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"area_id" uuid NOT NULL,
	CONSTRAINT "bus_route_area_route_id_area_id_pk" PRIMARY KEY("route_id","area_id")
);
--> statement-breakpoint
ALTER TABLE "bus_crew" ADD CONSTRAINT "bus_crew_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_crew_turn" ADD CONSTRAINT "bus_crew_turn_bus_id_bus_id_fk" FOREIGN KEY ("bus_id") REFERENCES "public"."bus"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_crew_turn" ADD CONSTRAINT "bus_crew_turn_crew_fk" FOREIGN KEY ("crew_id","role") REFERENCES "public"."bus_crew"("id","role") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_institution" ADD CONSTRAINT "bus_institution_bus_id_bus_id_fk" FOREIGN KEY ("bus_id") REFERENCES "public"."bus"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_institution" ADD CONSTRAINT "bus_institution_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_route" ADD CONSTRAINT "bus_route_bus_fk" FOREIGN KEY ("bus_id","institution_id") REFERENCES "public"."bus_institution"("bus_id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_route_area" ADD CONSTRAINT "bus_route_area_route_fk" FOREIGN KEY ("route_id","institution_id") REFERENCES "public"."bus_route"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bus_route_area" ADD CONSTRAINT "bus_route_area_area_fk" FOREIGN KEY ("area_id","institution_id") REFERENCES "public"."area"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bus_plate_live" ON "bus" USING btree (upper(regexp_replace("plate", '\s', '', 'g'))) WHERE "bus"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "bus_crew_turn_crew" ON "bus_crew_turn" USING btree ("crew_id");--> statement-breakpoint
CREATE INDEX "bus_route_bus" ON "bus_route" USING btree ("bus_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bus_route_name_live" ON "bus_route" USING btree ("institution_id",lower("name")) WHERE "bus_route"."removed_at" is null;--> statement-breakpoint
-- One driver and one supervisor on a bus each day (hand-written: drizzle has no exclusion constraint; btree_gist is s1_years').
ALTER TABLE public.bus_crew_turn ADD CONSTRAINT bus_crew_turn_one
  EXCLUDE USING gist (bus_id WITH =, role WITH =, daterange(from_day, until_day, '[]') WITH &&);--> statement-breakpoint
-- Removed, ended or corrected, never deleted; only a route's areas come and go.
CREATE TRIGGER bus_no_delete BEFORE DELETE ON public.bus FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER bus_no_truncate BEFORE TRUNCATE ON public.bus FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus AFTER INSERT OR UPDATE OR DELETE ON public.bus FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER bus_institution_no_delete BEFORE DELETE ON public.bus_institution FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER bus_institution_no_truncate BEFORE TRUNCATE ON public.bus_institution FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus_institution AFTER INSERT OR UPDATE OR DELETE ON public.bus_institution FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus_institution ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER bus_crew_no_delete BEFORE DELETE ON public.bus_crew FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER bus_crew_no_truncate BEFORE TRUNCATE ON public.bus_crew FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus_crew AFTER INSERT OR UPDATE OR DELETE ON public.bus_crew FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus_crew ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER bus_crew_turn_no_delete BEFORE DELETE ON public.bus_crew_turn FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER bus_crew_turn_no_truncate BEFORE TRUNCATE ON public.bus_crew_turn FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus_crew_turn AFTER INSERT OR UPDATE OR DELETE ON public.bus_crew_turn FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus_crew_turn ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER bus_route_no_delete BEFORE DELETE ON public.bus_route FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER bus_route_no_truncate BEFORE TRUNCATE ON public.bus_route FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus_route AFTER INSERT OR UPDATE OR DELETE ON public.bus_route FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus_route ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER bus_route_area_no_truncate BEFORE TRUNCATE ON public.bus_route_area FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_bus_route_area AFTER INSERT OR UPDATE OR DELETE ON public.bus_route_area FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bus_route_area ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.bus, public.bus_institution, public.bus_crew, public.bus_crew_turn, public.bus_route, public.bus_route_area FROM anon, authenticated;
--> statement-breakpoint
-- The portal's files (decision 11). Private: no policies on storage.objects, so only the server reads or writes it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('transport', 'transport', false, 2097152, ARRAY['application/pdf','image/jpeg','image/png'])
ON CONFLICT (id) DO NOTHING;
