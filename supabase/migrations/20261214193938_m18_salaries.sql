CREATE TYPE "public"."salary_adjustment_kind" AS ENUM('bonus', 'deduction', 'arrear');--> statement-breakpoint
CREATE TYPE "public"."salary_run_kind" AS ENUM('month', 'last');--> statement-breakpoint
CREATE TABLE "salary_adjustment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"kind" "salary_adjustment_kind" NOT NULL,
	"month" date NOT NULL,
	"fils" integer NOT NULL,
	"what" text NOT NULL,
	"entered_by" uuid,
	"entered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salary_adjustment_month" CHECK (extract(day from "salary_adjustment"."month") = 1),
	CONSTRAINT "salary_adjustment_fils" CHECK ("salary_adjustment"."fils" <> 0 and ("salary_adjustment"."kind" = 'arrear' or "salary_adjustment"."fils" > 0)),
	CONSTRAINT "salary_adjustment_what" CHECK (nullif(trim("salary_adjustment"."what"), '') is not null)
);
--> statement-breakpoint
CREATE TABLE "salary_advance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"fils" integer NOT NULL,
	"months" smallint NOT NULL,
	"first_month" date NOT NULL,
	"added_on" date NOT NULL,
	"added_by" uuid,
	"paid_on" date,
	"item_id" uuid,
	CONSTRAINT "salary_advance_fils" CHECK ("salary_advance"."fils" > 0),
	CONSTRAINT "salary_advance_months" CHECK ("salary_advance"."months" between 1 and 24),
	CONSTRAINT "salary_advance_first" CHECK (extract(day from "salary_advance"."first_month") = 1),
	CONSTRAINT "salary_advance_item" CHECK ("salary_advance"."item_id" is null or "salary_advance"."paid_on" is not null)
);
--> statement-breakpoint
CREATE TABLE "salary_advance_part" (
	"line_id" uuid NOT NULL,
	"advance_id" uuid NOT NULL,
	"fils" integer NOT NULL,
	CONSTRAINT "salary_advance_part_line_id_advance_id_pk" PRIMARY KEY("line_id","advance_id"),
	CONSTRAINT "salary_advance_part_fils" CHECK ("salary_advance_part"."fils" > 0)
);
--> statement-breakpoint
CREATE TABLE "salary_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"month" date NOT NULL,
	"staff_id" uuid NOT NULL,
	"basic" integer NOT NULL,
	"allowances" integer NOT NULL,
	"leave" integer NOT NULL,
	"bonus" integer NOT NULL,
	"deduction" integer NOT NULL,
	"arrears" integer NOT NULL,
	"advance" integer NOT NULL,
	"pay" integer NOT NULL,
	"net" integer NOT NULL,
	"carried" integer NOT NULL,
	"by_hand" boolean NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "salary_line_staff_month" UNIQUE("staff_id","month"),
	CONSTRAINT "salary_line_adds_up" CHECK ("salary_line"."basic" + "salary_line"."allowances" + "salary_line"."leave" + "salary_line"."bonus" + "salary_line"."deduction" + "salary_line"."arrears" = "salary_line"."pay" + "salary_line"."carried"
        and "salary_line"."net" = "salary_line"."pay" + "salary_line"."advance" and "salary_line"."pay" >= 0 and "salary_line"."net" >= 0 and "salary_line"."advance" <= 0 and "salary_line"."carried" <= 0
        and ("salary_line"."pay" = 0 or "salary_line"."carried" = 0))
);
--> statement-breakpoint
CREATE TABLE "salary_paid" (
	"run_id" uuid PRIMARY KEY NOT NULL,
	"paid_on" date NOT NULL,
	"paid_by" uuid,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"bank_from" uuid,
	"hand_from" uuid
);
--> statement-breakpoint
CREATE TABLE "salary_part" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_id" uuid NOT NULL,
	"month" date NOT NULL,
	"leave_id" uuid,
	"fils" integer NOT NULL,
	CONSTRAINT "salary_part_month" CHECK (extract(day from "salary_part"."month") = 1)
);
--> statement-breakpoint
CREATE TABLE "salary_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"kind" "salary_run_kind" NOT NULL,
	"month" date NOT NULL,
	"finalized_on" date NOT NULL,
	"finalized_by" uuid,
	"finalized_at" timestamp with time zone DEFAULT now() NOT NULL,
	"item_id" uuid,
	CONSTRAINT "salary_run_id_month" UNIQUE("id","month"),
	CONSTRAINT "salary_run_first" CHECK (extract(day from "salary_run"."month") = 1)
);
--> statement-breakpoint
ALTER TABLE "salary_adjustment" ADD CONSTRAINT "salary_adjustment_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_adjustment" ADD CONSTRAINT "salary_adjustment_entered_by_user_profile_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD CONSTRAINT "salary_advance_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD CONSTRAINT "salary_advance_added_by_user_profile_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user_profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD CONSTRAINT "salary_advance_item_id_book_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."book_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance_part" ADD CONSTRAINT "salary_advance_part_line_id_salary_line_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."salary_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_advance_part" ADD CONSTRAINT "salary_advance_part_advance_id_salary_advance_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."salary_advance"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_line" ADD CONSTRAINT "salary_line_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_line" ADD CONSTRAINT "salary_line_run_fk" FOREIGN KEY ("run_id","month") REFERENCES "public"."salary_run"("id","month") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_run_id_salary_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."salary_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_paid_by_user_profile_user_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_bank_from_book_account_id_fk" FOREIGN KEY ("bank_from") REFERENCES "public"."book_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_paid" ADD CONSTRAINT "salary_paid_hand_from_book_account_id_fk" FOREIGN KEY ("hand_from") REFERENCES "public"."book_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_part" ADD CONSTRAINT "salary_part_line_id_salary_line_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."salary_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_part" ADD CONSTRAINT "salary_part_leave_id_staff_leave_id_fk" FOREIGN KEY ("leave_id") REFERENCES "public"."staff_leave"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_run" ADD CONSTRAINT "salary_run_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_run" ADD CONSTRAINT "salary_run_finalized_by_user_profile_user_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_run" ADD CONSTRAINT "salary_run_item_id_book_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."book_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "salary_adjustment_staff_month" ON "salary_adjustment" USING btree ("staff_id","month");--> statement-breakpoint
CREATE INDEX "salary_advance_staff" ON "salary_advance" USING btree ("staff_id");--> statement-breakpoint
CREATE INDEX "salary_part_line" ON "salary_part" USING btree ("line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "salary_run_month" ON "salary_run" USING btree ("institution_id","month") WHERE "salary_run"."kind" = 'month';--> statement-breakpoint
-- A finalized month never changes (CLAUDE.md, ADR-026): what it was made of is closed with it.
CREATE FUNCTION public.salary_finalized(p_staff uuid, p_month date) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM salary_line WHERE staff_id = p_staff AND month >= p_month)
      OR EXISTS (SELECT 1 FROM salary_run r JOIN staff_member m ON m.institution_id = r.institution_id
                 WHERE m.id = p_staff AND r.kind = 'month' AND r.month >= p_month
                   -- whoever left by the end of that month is not in it: their last salary is a run of its own
                   AND (m.last_day IS NULL OR m.last_day >= r.month + interval '1 month'))
$$;
--> statement-breakpoint
CREATE FUNCTION public.salary_adjustment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'salary_adjustment_fixed'; END IF;
  IF TG_OP = 'INSERT' AND public.salary_finalized(NEW.staff_id, NEW.month)
     OR TG_OP = 'DELETE' AND public.salary_finalized(OLD.staff_id, OLD.month) THEN
    RAISE EXCEPTION 'salary_month_finalized';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER salary_adjustment_guard BEFORE INSERT OR UPDATE OR DELETE ON public.salary_adjustment FOR EACH ROW EXECUTE FUNCTION public.salary_adjustment_guard();
--> statement-breakpoint
-- A raise starts in a month that is not finalized yet; the months paid keep the salary they were paid on.
CREATE FUNCTION public.staff_salary_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM salary_line WHERE staff_id = NEW.staff_id AND month >= NEW.from_month)
     OR TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM salary_line WHERE staff_id = OLD.staff_id AND month >= OLD.from_month) THEN
    RAISE EXCEPTION 'salary_month_finalized';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_salary_guard BEFORE INSERT OR UPDATE OR DELETE ON public.staff_salary FOR EACH ROW EXECUTE FUNCTION public.staff_salary_guard();
--> statement-breakpoint
CREATE FUNCTION public.staff_salary_allowance_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM staff_salary s JOIN salary_line l ON l.staff_id = s.staff_id AND l.month >= s.from_month
             WHERE s.id = COALESCE(NEW.salary_id, OLD.salary_id)) THEN
    RAISE EXCEPTION 'salary_month_finalized';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER staff_salary_allowance_fixed BEFORE INSERT OR UPDATE OR DELETE ON public.staff_salary_allowance FOR EACH ROW EXECUTE FUNCTION public.staff_salary_allowance_fixed();
--> statement-breakpoint
-- An advance changes once, when it is paid out; one that is paid out is never removed.
CREATE FUNCTION public.salary_advance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.paid_on IS NOT NULL
     OR TG_OP = 'UPDATE' AND (NEW.staff_id, NEW.fils, NEW.months, NEW.first_month, NEW.added_on)
        IS DISTINCT FROM (OLD.staff_id, OLD.fils, OLD.months, OLD.first_month, OLD.added_on) THEN
    RAISE EXCEPTION 'salary_advance_fixed';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER salary_advance_guard BEFORE UPDATE OR DELETE ON public.salary_advance FOR EACH ROW EXECUTE FUNCTION public.salary_advance_guard();
--> statement-breakpoint
-- The finalized month itself: insert-only (money_row_immutable and money_no_truncate are M12's).
CREATE TRIGGER salary_run_no_change BEFORE UPDATE OR DELETE ON public.salary_run FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER salary_line_no_change BEFORE UPDATE OR DELETE ON public.salary_line FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER salary_part_no_change BEFORE UPDATE OR DELETE ON public.salary_part FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER salary_advance_part_no_change BEFORE UPDATE OR DELETE ON public.salary_advance_part FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER salary_paid_no_change BEFORE UPDATE OR DELETE ON public.salary_paid FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER salary_run_no_truncate BEFORE TRUNCATE ON public.salary_run FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER salary_line_no_truncate BEFORE TRUNCATE ON public.salary_line FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER salary_part_no_truncate BEFORE TRUNCATE ON public.salary_part FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER salary_advance_part_no_truncate BEFORE TRUNCATE ON public.salary_advance_part FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER salary_paid_no_truncate BEFORE TRUNCATE ON public.salary_paid FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_salary_adjustment AFTER INSERT OR UPDATE OR DELETE ON public.salary_adjustment FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_adjustment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_salary_advance AFTER INSERT OR UPDATE OR DELETE ON public.salary_advance FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_advance ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_salary_run AFTER INSERT OR UPDATE OR DELETE ON public.salary_run FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_salary_line AFTER INSERT OR UPDATE OR DELETE ON public.salary_line FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_line ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_salary_part AFTER INSERT OR UPDATE OR DELETE ON public.salary_part FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_part ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_salary_advance_part AFTER INSERT OR UPDATE OR DELETE ON public.salary_advance_part FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_advance_part ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_salary_paid AFTER INSERT OR UPDATE OR DELETE ON public.salary_paid FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.salary_paid ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.salary_adjustment, public.salary_advance, public.salary_run, public.salary_line, public.salary_part, public.salary_advance_part, public.salary_paid FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.salary_finalized(uuid, date), public.salary_adjustment_guard(), public.staff_salary_guard(), public.staff_salary_allowance_fixed(), public.salary_advance_guard() FROM PUBLIC, anon, authenticated;
