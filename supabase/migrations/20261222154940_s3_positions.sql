CREATE TABLE "bus_position" (
	"bus_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	CONSTRAINT "bus_position_bus_id_at_pk" PRIMARY KEY("bus_id","at"),
	CONSTRAINT "bus_position_on_earth" CHECK ("bus_position"."lat" between -90 and 90 and "bus_position"."lng" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "map_lat" double precision;--> statement-breakpoint
ALTER TABLE "institution" ADD COLUMN "map_lng" double precision;--> statement-breakpoint
ALTER TABLE "bus" ADD COLUMN "phone_code_hash" text;--> statement-breakpoint
ALTER TABLE "bus" ADD COLUMN "phone_code_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bus_position" ADD CONSTRAINT "bus_position_bus_id_bus_id_fk" FOREIGN KEY ("bus_id") REFERENCES "public"."bus"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bus_position_at" ON "bus_position" USING btree ("at");--> statement-breakpoint
ALTER TABLE "bus" ADD CONSTRAINT "bus_phone_code_once" UNIQUE("phone_code_hash");--> statement-breakpoint
ALTER TABLE "institution" ADD CONSTRAINT "institution_map_location" CHECK (("institution"."map_lat" is null) = ("institution"."map_lng" is null) and "institution"."map_lat" between -90 and 90 and "institution"."map_lng" between -180 and 180);--> statement-breakpoint
ALTER TABLE "bus" ADD CONSTRAINT "bus_phone" CHECK (("bus"."phone_code_hash" is null) = ("bus"."phone_code_at" is null));
--> statement-breakpoint
-- A stream, not a record (stage 3, decision 12): no audit trigger, and rows go after 30 days. The Data API exposes nothing.
ALTER TABLE public.bus_position ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.bus_position FROM anon, authenticated;
