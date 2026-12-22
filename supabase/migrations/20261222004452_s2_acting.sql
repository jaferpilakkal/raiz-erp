CREATE TABLE "acting_class_teacher" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"division_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"leave_id" uuid NOT NULL,
	"named_by" uuid NOT NULL,
	"named_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" uuid
);
--> statement-breakpoint
-- Before the key that names it.
ALTER TABLE "division" ADD CONSTRAINT "division_id_institution" UNIQUE("id","institution_id");--> statement-breakpoint
ALTER TABLE "acting_class_teacher" ADD CONSTRAINT "acting_class_teacher_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acting_class_teacher" ADD CONSTRAINT "acting_class_teacher_leave_id_staff_leave_id_fk" FOREIGN KEY ("leave_id") REFERENCES "public"."staff_leave"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acting_class_teacher" ADD CONSTRAINT "acting_class_teacher_division_fk" FOREIGN KEY ("division_id","institution_id") REFERENCES "public"."division"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "acting_class_teacher_live" ON "acting_class_teacher" USING btree ("division_id","leave_id") WHERE "acting_class_teacher"."ended_at" is null;--> statement-breakpoint
-- A place is ended, never deleted (decision 3).
CREATE TRIGGER acting_class_teacher_no_delete BEFORE DELETE ON public.acting_class_teacher FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER acting_class_teacher_no_truncate BEFORE TRUNCATE ON public.acting_class_teacher FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_acting_class_teacher AFTER INSERT OR UPDATE OR DELETE ON public.acting_class_teacher FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.acting_class_teacher ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.acting_class_teacher FROM anon, authenticated;
