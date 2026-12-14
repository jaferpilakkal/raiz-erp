ALTER TYPE "public"."book_entry_kind" ADD VALUE 'salary_paid';--> statement-breakpoint
-- Hand-written from here. Salary counts in the month worked (the owner, 13 Dec 2026; remaining-portals §2.2): from
-- Finalize until Paid the month's salaries are owed by the school, one open item per run.
CREATE FUNCTION public.book_account_salaries(p_institution uuid) RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO book_account (institution_id, type, key, name, by_item, sort)
  VALUES (p_institution, 'owed_by', 'salaries_to_pay', 'Salaries to pay', true, 17)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.institution_book_accounts() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM book_accounts_for(NEW.id);
  PERFORM book_account_salaries(NEW.id);
  RETURN NULL;
END $$;
--> statement-breakpoint
SELECT public.book_account_salaries(id) FROM public.institution;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.book_account_salaries(uuid) FROM PUBLIC, anon, authenticated;
