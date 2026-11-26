-- M10 (data-model §10, requirements P2.3): the year runs 1 April – 31 March. The production year 2027–2028 (inserted
-- by m9b_masters) moves from 1 Sep – 30 Jun. Data, not schema: it reaches production through db-push like the rest.
-- No document prints the year's dates, so no letter or card gets a new version.
UPDATE public.academic_year SET start_date = '2027-04-01', end_date = '2028-03-31'
WHERE id = '33333333-3333-4333-8333-333333333333';
