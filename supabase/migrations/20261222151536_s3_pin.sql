ALTER TABLE "enrolment" ADD COLUMN "pin_lat" double precision;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "pin_lng" double precision;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "pin_placed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "pin_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "pin_verified_by" uuid;--> statement-breakpoint
ALTER TABLE "bus_place" ADD COLUMN "pin_lat" double precision;--> statement-breakpoint
ALTER TABLE "bus_place" ADD COLUMN "pin_lng" double precision;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_pin_verified_by_user_profile_user_id_fk" FOREIGN KEY ("pin_verified_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_pin" CHECK (num_nonnulls("enrolment"."pin_lat", "enrolment"."pin_lng", "enrolment"."pin_placed_at") in (0, 3));--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_pin_range" CHECK ("enrolment"."pin_lat" between -90 and 90 and "enrolment"."pin_lng" between -180 and 180);--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_pin_verified" CHECK (num_nonnulls("enrolment"."pin_verified_at", "enrolment"."pin_verified_by") in (0, 2) and ("enrolment"."pin_verified_at" is null or "enrolment"."pin_lat" is not null));--> statement-breakpoint
ALTER TABLE "bus_place" ADD CONSTRAINT "bus_place_pin" CHECK (("bus_place"."pin_lat" is null) = ("bus_place"."pin_lng" is null));
--> statement-breakpoint
-- A new area or pick-up point takes the pin's verification off, whoever writes it: the pin stays (stage 3, task 7.1).
CREATE FUNCTION public.unverify_pin() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.pin_verified_at := NULL;
  NEW.pin_verified_by := NULL;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER enrolment_pin_unverify BEFORE UPDATE OF area_id, pickup_point ON public.enrolment FOR EACH ROW
  WHEN (OLD.area_id IS DISTINCT FROM NEW.area_id OR OLD.pickup_point IS DISTINCT FROM NEW.pickup_point)
  EXECUTE FUNCTION public.unverify_pin();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.unverify_pin() FROM PUBLIC, anon, authenticated;
