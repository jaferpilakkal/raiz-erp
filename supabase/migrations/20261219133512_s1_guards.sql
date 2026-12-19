-- Stage 1 PR 1 (docs/plans/stage-1.md, tasks 1.1 to 1.5): the database protects its records. The leftover roles go
-- first, so that the two checks below hold: `user_profile.role` says only "is Super Admin" since 7 Dec 2026, and a
-- `super_admin` grant gives nothing. No other row changes (the owner's yes of 19 Dec 2026, Q34).
UPDATE "user_profile" SET "role" = NULL WHERE "role" <> 'super_admin';
--> statement-breakpoint
DELETE FROM "staff_access" WHERE "role" = 'super_admin';
--> statement-breakpoint
ALTER TABLE "document" DROP CONSTRAINT "document_receipt_payment";--> statement-breakpoint
ALTER TABLE "document" DROP CONSTRAINT "document_refund_letter";--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_subject";--> statement-breakpoint
ALTER TABLE "guardian" DROP CONSTRAINT "guardian_student_id_student_id_fk";
--> statement-breakpoint
ALTER TABLE "book_account" DROP CONSTRAINT "book_account_institution_id_institution_id_fk";
--> statement-breakpoint
ALTER TABLE "appraisal" DROP CONSTRAINT "appraisal_started_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "appraisal" DROP CONSTRAINT "appraisal_filled_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "appraisal" DROP CONSTRAINT "appraisal_finished_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "holiday" DROP CONSTRAINT "holiday_institution_id_institution_id_fk";
--> statement-breakpoint
ALTER TABLE "hr_list_item" DROP CONSTRAINT "hr_list_item_institution_id_institution_id_fk";
--> statement-breakpoint
ALTER TABLE "hr_setting" DROP CONSTRAINT "hr_setting_institution_id_institution_id_fk";
--> statement-breakpoint
ALTER TABLE "hr_start" DROP CONSTRAINT "hr_start_confirmed_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "salary_adjustment" DROP CONSTRAINT "salary_adjustment_entered_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "salary_advance" DROP CONSTRAINT "salary_advance_added_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "salary_paid" DROP CONSTRAINT "salary_paid_paid_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "salary_run" DROP CONSTRAINT "salary_run_finalized_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_leave" DROP CONSTRAINT "staff_leave_entered_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_leave" DROP CONSTRAINT "staff_leave_verified_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_warning" DROP CONSTRAINT "staff_warning_added_by_user_profile_user_id_fk";
--> statement-breakpoint
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_account" ADD CONSTRAINT "book_account_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holiday" ADD CONSTRAINT "holiday_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_list_item" ADD CONSTRAINT "hr_list_item_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_setting" ADD CONSTRAINT "hr_setting_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "institution_one_main" ON "institution" USING btree ("is_main") WHERE "institution"."is_main";--> statement-breakpoint
ALTER TABLE "staff_access" ADD CONSTRAINT "staff_access_role" CHECK ("staff_access"."role" <> 'super_admin');--> statement-breakpoint
ALTER TABLE "user_profile" ADD CONSTRAINT "user_profile_role" CHECK ("user_profile"."role" = 'super_admin');--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_no_money" CHECK ("document"."kind" in ('receipt', 'credit_note', 'refund_letter') or ("document"."payment_id" is null and "document"."refund_id" is null));--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_receipt_payment" CHECK ("document"."kind" <> 'receipt' or ("document"."payment_id" is not null and "document"."refund_id" is null));--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_refund_letter" CHECK ("document"."kind" <> 'refund_letter' or ("document"."refund_id" is not null and "document"."payment_id" is null));--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_subject" CHECK (("email_send"."document_id" is not null) = ("email_send"."kind" in ('approved', 'receipt', 'refund', 'cancelled'))
        and ("email_send"."application_id" is not null) = ("email_send"."kind" in ('form_received', 'needs_info', 'rejected', 'approved'))
        and ("email_send"."enrolment_id" is not null) = ("email_send"."kind" in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested'))
        and ("email_send"."salary_line_id" is not null) = ("email_send"."kind" = 'salary_slip')
        and ("email_send"."institution_id" is not null) = ("email_send"."kind" = 'staff_expiry'));
--> statement-breakpoint
-- Hand-written from here. 1.1 (DR-37): none of these can be emptied at once; the function is M12's.
CREATE TRIGGER change_log_no_truncate BEFORE TRUNCATE ON public.change_log FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER unlock_event_no_truncate BEFORE TRUNCATE ON public.unlock_event FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER email_send_no_truncate BEFORE TRUNCATE ON public.email_send FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER document_no_truncate BEFORE TRUNCATE ON public.document FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER salary_advance_no_truncate BEFORE TRUNCATE ON public.salary_advance FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER salary_adjustment_no_truncate BEFORE TRUNCATE ON public.salary_adjustment FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER staff_salary_no_truncate BEFORE TRUNCATE ON public.staff_salary FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER staff_salary_allowance_no_truncate BEFORE TRUNCATE ON public.staff_salary_allowance FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER appraisal_no_truncate BEFORE TRUNCATE ON public.appraisal FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER book_account_no_truncate BEFORE TRUNCATE ON public.book_account FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER staff_member_no_truncate BEFORE TRUNCATE ON public.staff_member FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER hr_list_item_no_truncate BEFORE TRUNCATE ON public.hr_list_item FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
-- 1.2 (DR-37): the yearly purge (lib/workflows/retention.ts) may delete an audit copy only once the form it was about
-- is gone, whatever the purge selects. A plan goes only after its form: the form names it.
CREATE OR REPLACE FUNCTION public.change_log_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_row   jsonb := coalesce(OLD."new", OLD."old");
  v_about uuid := CASE
    WHEN OLD.table_name IN ('application', 'fee_plan') THEN OLD.row_id
    WHEN OLD.table_name IN ('fee_plan_line', 'discount') THEN (v_row ->> 'fee_plan_id')::uuid
    WHEN OLD.table_name = 'email_send' THEN (v_row ->> 'application_id')::uuid
  END;
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.retention_purge', true) = 'on' AND v_about IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM application WHERE id = v_about)
     AND NOT EXISTS (SELECT 1 FROM fee_plan WHERE id = v_about) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'change_log is append-only';
END $$;
--> statement-breakpoint
-- A mail names its form, so it goes just before it: only a rejected form's, which no student came from.
CREATE OR REPLACE FUNCTION public.email_send_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.retention_purge', true) = 'on'
     AND OLD.document_id IS NULL AND OLD.enrolment_id IS NULL
     AND EXISTS (SELECT 1 FROM application WHERE id = OLD.application_id AND status = 'rejected') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'email_send rows are kept: a new attempt is a new row';
END $$;
--> statement-breakpoint
-- 1.4 (DR-53): an account is switched off, never deleted, so an institution never takes its accounts with it.
CREATE OR REPLACE FUNCTION public.book_account_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (NEW.id, NEW.institution_id, NEW.type, NEW.key, NEW.by_item)
     IS DISTINCT FROM (OLD.id, OLD.institution_id, OLD.type, OLD.key, OLD.by_item) THEN
    RAISE EXCEPTION 'books_account_fixed';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER book_account_guard BEFORE UPDATE OR DELETE ON public.book_account FOR EACH ROW EXECUTE FUNCTION public.book_account_guard();
--> statement-breakpoint
-- Who started, filled in or finished an appraisal was left out of the guard because deleting a login emptied it
-- (ON DELETE SET NULL). It no longer does, so a finished appraisal keeps every column.
CREATE OR REPLACE FUNCTION public.appraisal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.state = 'finished' AND (TG_OP = 'DELETE' OR NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'appraisal_is_finished';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
--> statement-breakpoint
-- 1.5 (DR-72): a table without an `id` is logged under the first uuid of its primary key (its login, its institution,
-- its run), so its rows can be found; `new` and `old` still hold the whole key.
CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor  uuid := nullif(current_setting('app.actor_id', true), '')::uuid;
  v_reason text := nullif(current_setting('app.reason', true), '');
  v_old    jsonb := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_new    jsonb := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_src    jsonb := coalesce(v_new, v_old);
  v_id     text := v_src ->> 'id';
  v_cols   text[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT array_agg(k ORDER BY k) INTO v_cols
    FROM jsonb_object_keys(v_new) k WHERE v_new -> k IS DISTINCT FROM v_old -> k;
    IF v_cols IS NULL THEN RETURN NEW; END IF; -- no real change
  END IF;
  IF v_id IS NULL THEN
    SELECT v_src ->> a.attname INTO v_id
    FROM pg_index i
    CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, place)
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
    WHERE i.indrelid = TG_RELID AND i.indisprimary AND a.atttypid = 'uuid'::regtype
    ORDER BY k.place LIMIT 1;
  END IF;
  INSERT INTO public.change_log (actor_user_id, table_name, row_id, action, old, new, changed_columns, reason)
  VALUES (v_actor, TG_TABLE_NAME, v_id::uuid,
          lower(TG_OP)::public.audit_action, v_old, v_new, v_cols, v_reason);
  RETURN coalesce(NEW, OLD);
END $$;
--> statement-breakpoint
-- Reading the bell is not a change to a record.
DROP TRIGGER audit_bell_read ON public.bell_read;
