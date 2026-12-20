-- The last rules of the records, kept by the database too (stage 1, PR 16; DR-36). No row changes: with a row that
-- breaks one, it stops here with the count, and nothing has changed.
-- 16.1. True when a child's term entries are not exactly what their money says: each payment in the terms with its whole
-- amount, a cancelled one taken out of each of them again, each refund out of its own term, and each carry out of one
-- term and into the next of the same child. What the terms hold is then what is held.
CREATE FUNCTION public.fee_sums_broken(p_enrolment uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM payment p
    WHERE p.enrolment_id = p_enrolment AND p.amount <> (
      SELECT coalesce(sum(t.amount), 0) FROM term_entry t
      WHERE t.enrolment_id = p_enrolment AND t.payment_id = p.id AND t.kind = 'payment')
  ) OR EXISTS (
    SELECT 1 FROM payment p JOIN term_entry t ON t.enrolment_id = p_enrolment AND t.payment_id = p.id
    WHERE p.enrolment_id = p_enrolment
    GROUP BY p.id, t.term
    HAVING coalesce(sum(t.amount) FILTER (WHERE t.kind = 'cancellation'), 0)
      <> CASE WHEN p.cancelled_at IS NULL THEN 0 ELSE -coalesce(sum(t.amount) FILTER (WHERE t.kind = 'payment'), 0) END
  ) OR EXISTS (
    SELECT 1 FROM refund r
    WHERE r.enrolment_id = p_enrolment AND NOT EXISTS (
      SELECT 1 FROM term_entry t
      WHERE t.enrolment_id = p_enrolment AND t.refund_id = r.id AND t.term = r.term AND t.amount = -r.amount)
  ) OR EXISTS (
    SELECT 1 FROM term_entry o
    WHERE o.enrolment_id = p_enrolment AND o.carry_id IS NOT NULL AND (
      (o.kind = 'carry_out') <> (o.amount < 0)
      OR NOT EXISTS (
        SELECT 1 FROM term_entry i
        WHERE i.enrolment_id = p_enrolment AND i.carry_id = o.carry_id AND i.amount = -o.amount
          AND i.term = o.term + CASE o.kind WHEN 'carry_out' THEN 1 ELSE -1 END))
  )
$$;
--> statement-breakpoint
DO $$
DECLARE
  rule   text;
  n      bigint;
  broken text[] := '{}';
BEGIN
  FOR rule, n IN
    SELECT 'children whose terms do not hold what their money says', count(*) FROM enrolment WHERE fee_sums_broken(id)
    UNION ALL
    SELECT 'days closed out of order or before they came', count(*)
    FROM day_close d JOIN books b ON b.institution_id = d.institution_id
    WHERE d.day > (d.closed_at AT TIME ZONE 'Asia/Dubai')::date OR d.day < b.go_live
      OR (d.day > b.go_live
          AND NOT EXISTS (SELECT 1 FROM day_close p WHERE p.institution_id = d.institution_id AND p.day = d.day - 1))
    UNION ALL
    SELECT 'months closed out of order, before their days or before they were over', count(*)
    FROM month_close m JOIN books b ON b.institution_id = m.institution_id
    WHERE (m.month + interval '1 month')::date > (m.closed_at AT TIME ZONE 'Asia/Dubai')::date
      OR m.month < date_trunc('month', b.go_live)::date
      OR (m.month > date_trunc('month', b.go_live)::date
          AND NOT EXISTS (SELECT 1 FROM month_close p WHERE p.institution_id = m.institution_id
                          AND p.month = (m.month - interval '1 month')::date))
      OR NOT EXISTS (SELECT 1 FROM day_close d WHERE d.institution_id = m.institution_id
                     AND d.day = (m.month + interval '1 month')::date - 1)
    UNION ALL
    SELECT 'leaves that share a day with another', count(*) FROM staff_leave l
    WHERE l.removed_at IS NULL AND EXISTS (
      SELECT 1 FROM staff_leave o WHERE o.employment_id = l.employment_id AND o.id <> l.id AND o.removed_at IS NULL
        AND o.from_date <= l.to_date AND o.to_date >= l.from_date)
  LOOP
    IF n > 0 THEN broken := broken || format('%s %s', n, rule); END IF;
  END LOOP;
  IF cardinality(broken) > 0 THEN
    RAISE EXCEPTION 's1_last_guards found %. Nothing was changed.', array_to_string(broken, ', ');
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "holiday" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "day_close" ADD CONSTRAINT "day_close_come" CHECK ("day_close"."day" <= ("day_close"."closed_at" at time zone 'Asia/Dubai')::date);--> statement-breakpoint
ALTER TABLE "month_close" ADD CONSTRAINT "month_close_over" CHECK (("month_close"."month" + interval '1 month')::date <= ("month_close"."closed_at" at time zone 'Asia/Dubai')::date);
--> statement-breakpoint
-- Hand-written from here. 16.1, checked at commit, when the payment, refund or carry has all its entries.
CREATE FUNCTION public.fee_sums_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF fee_sums_broken(NEW.enrolment_id) THEN RAISE EXCEPTION 'fee_sums_broken'; END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER term_entry_sums AFTER INSERT ON public.term_entry DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fee_sums_guard();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER payment_sums AFTER INSERT OR UPDATE ON public.payment DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fee_sums_guard();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER refund_sums AFTER INSERT ON public.refund DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fee_sums_guard();
--> statement-breakpoint
-- 16.2 (decision 14). A day follows the last closed one, or is the books' first; a month likewise, once its last day is
-- closed. That neither is closed before its time is the rows' own check above. The notes in To check, the matched bank
-- and HR's salaries stay the app's. An earlier row of the same insert counts, so many days can close at once.
CREATE OR REPLACE FUNCTION public.book_close_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_go_live date;
  v_next    date;
BEGIN
  SELECT go_live INTO v_go_live FROM books WHERE institution_id = NEW.institution_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'books_not_started'; END IF;
  IF TG_TABLE_NAME = 'day_close' THEN
    SELECT max(day) + 1 INTO v_next FROM day_close WHERE institution_id = NEW.institution_id;
    IF NEW.day <> coalesce(v_next, v_go_live) THEN RAISE EXCEPTION 'books_day_order'; END IF;
  ELSE
    SELECT (max(month) + interval '1 month')::date INTO v_next FROM month_close WHERE institution_id = NEW.institution_id;
    IF NEW.month <> coalesce(v_next, date_trunc('month', v_go_live)::date) THEN RAISE EXCEPTION 'books_month_order'; END IF;
    IF NOT EXISTS (SELECT 1 FROM day_close WHERE institution_id = NEW.institution_id
                   AND day = (NEW.month + interval '1 month')::date - 1) THEN
      RAISE EXCEPTION 'books_days_open';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- 16.3. Drizzle has no exclusion constraint; btree_gist is s1_years'.
ALTER TABLE public.staff_leave ADD CONSTRAINT staff_leave_no_overlap
  EXCLUDE USING gist (employment_id WITH =, daterange(from_date, to_date, '[]') WITH &&) WHERE (removed_at IS NULL);
--> statement-breakpoint
CREATE TRIGGER staff_leave_no_delete BEFORE DELETE ON public.staff_leave FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER staff_warning_no_delete BEFORE DELETE ON public.staff_warning FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER holiday_no_delete BEFORE DELETE ON public.holiday FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
-- 16.4. A counter that went down would print a number twice.
CREATE FUNCTION public.number_counter_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.last < OLD.last
     OR (NEW.institution_id, NEW.kind, NEW.academic_year_id) IS DISTINCT FROM (OLD.institution_id, OLD.kind, OLD.academic_year_id) THEN
    RAISE EXCEPTION 'number_counter never goes down';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER number_counter_guard BEFORE UPDATE OR DELETE ON public.number_counter FOR EACH ROW EXECUTE FUNCTION public.number_counter_guard();
--> statement-breakpoint
-- A name put right and a person switched off are the only changes, and HR joining a name to its staff record.
CREATE FUNCTION public.book_party_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (NEW.id, NEW.institution_id, NEW.kind, NEW.other_id)
     IS DISTINCT FROM (OLD.id, OLD.institution_id, OLD.kind, OLD.other_id) THEN
    RAISE EXCEPTION 'books_party_fixed';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER book_party_guard BEFORE UPDATE OR DELETE ON public.book_party FOR EACH ROW EXECUTE FUNCTION public.book_party_guard();
--> statement-breakpoint
CREATE TRIGGER export_log_no_change BEFORE UPDATE OR DELETE ON public.export_log FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER staff_leave_no_truncate BEFORE TRUNCATE ON public.staff_leave FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER staff_warning_no_truncate BEFORE TRUNCATE ON public.staff_warning FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER holiday_no_truncate BEFORE TRUNCATE ON public.holiday FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER number_counter_no_truncate BEFORE TRUNCATE ON public.number_counter FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER book_party_no_truncate BEFORE TRUNCATE ON public.book_party FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER export_log_no_truncate BEFORE TRUNCATE ON public.export_log FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.fee_sums_broken(uuid), public.fee_sums_guard(), public.number_counter_guard(), public.book_party_guard() FROM PUBLIC, anon, authenticated;
