CREATE TYPE "public"."leave_decision" AS ENUM('paid_medical', 'paid_special', 'unpaid');--> statement-breakpoint
CREATE TYPE "public"."unpaid_from" AS ENUM('total', 'allowances', 'basic');--> statement-breakpoint
CREATE TABLE "holiday" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "holiday_dates" CHECK ("holiday"."from_date" <= "holiday"."to_date"),
	CONSTRAINT "holiday_named" CHECK (nullif(trim("holiday"."name"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "staff_leave" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"half_day" boolean DEFAULT false NOT NULL,
	"long_leave" boolean DEFAULT false NOT NULL,
	"entered_by" uuid,
	"entered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision" "leave_decision",
	"unpaid_from" "unpaid_from",
	"reason" text,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	CONSTRAINT "staff_leave_dates" CHECK ("staff_leave"."from_date" <= "staff_leave"."to_date"),
	CONSTRAINT "staff_leave_half" CHECK (not "staff_leave"."half_day" or ("staff_leave"."from_date" = "staff_leave"."to_date" and not "staff_leave"."long_leave")),
	CONSTRAINT "staff_leave_verified" CHECK (("staff_leave"."decision" is null) = ("staff_leave"."verified_at" is null)),
	CONSTRAINT "staff_leave_unpaid" CHECK (("staff_leave"."decision" is not distinct from 'unpaid') = ("staff_leave"."unpaid_from" is not null)),
	CONSTRAINT "staff_leave_reason" CHECK (("staff_leave"."decision" is not distinct from 'paid_special') = (nullif(trim("staff_leave"."reason"), '') is not null))
);
--> statement-breakpoint
ALTER TABLE "holiday" ADD CONSTRAINT "holiday_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_entered_by_user_profile_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_verified_by_user_profile_user_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "holiday_institution" ON "holiday" USING btree ("institution_id","from_date");--> statement-breakpoint
CREATE INDEX "staff_leave_staff" ON "staff_leave" USING btree ("staff_id","from_date");--> statement-breakpoint
CREATE TRIGGER audit_holiday AFTER INSERT OR UPDATE OR DELETE ON public.holiday FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_staff_leave AFTER INSERT OR UPDATE OR DELETE ON public.staff_leave FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.holiday ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_leave ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.holiday, public.staff_leave FROM anon, authenticated;
