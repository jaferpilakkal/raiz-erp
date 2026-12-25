#!/bin/bash
# UI audit: capture every route of the LOCAL app (local Supabase stack, seed users, the e2e suite's leftover data).
# Never point this at a remote database. GitHub runs it for any commit pushed to shots/<name>
# (.github/workflows/captures.yml). To run it here, from the repo root:
#   pnpm db:reset && pnpm build && pnpm e2e ; bash docs/ui-audit/tools/capture.sh
# Output: docs/ui-audit/evidence/{shots,full,html,metrics.json}, and the same again at 375 px in evidence-375
set -u
OUT="${1:-docs/ui-audit/evidence}"
DB="docker exec -i supabase_db_raiz-erp psql -U postgres -At"
q() { $DB -c "$1" | head -1 | tr -d '\r'; }

# the local seed password, read from the project's own fixture (never typed here)
SEED_PASSWORD=$(grep -o 'PASSWORD = "[^"]*"' tests/e2e/helpers.ts | cut -d'"' -f2)
export SEED_PASSWORD

# a fictional accountant for the local stack, made the way supabase/seed.sql makes the other staff
$DB -v pw="$SEED_PASSWORD" <<'SQL' >/dev/null
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', 'abababab-abab-4bab-8bab-abababababab', 'authenticated',
        'authenticated', 'accountant@raiz.test', extensions.crypt(:'pw', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
on conflict do nothing;
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
from auth.users u where u.email = 'accountant@raiz.test'
  and not exists (select 1 from auth.identities i where i.user_id = u.id);
insert into public.user_profile (user_id, full_name, role)
values ('abababab-abab-4bab-8bab-abababababab', 'Demo Accountant Example Name', null) on conflict do nothing;
insert into public.staff_access (user_id, institution_id, role)
select 'abababab-abab-4bab-8bab-abababababab', id, 'accountant' from public.institution on conflict do nothing;
SQL
export ACCOUNTANT_EMAIL=accountant@raiz.test

# the app on port 3100 (the e2e port); start the built app when nothing answers there
if ! curl -sf -o /dev/null http://localhost:3100/login; then
  # made-up Nomod settings, so the parent's Fees show their Pay button; nothing is pressed
  export NOMOD_KEY_RLC=made-up NOMOD_KEY_RZG=made-up NOMOD_WEBHOOK_SECRET_RLC=made-up NOMOD_WEBHOOK_SECRET_RZG=made-up
  (pnpm start --port 3100 >/tmp/raiz-start.log 2>&1 &)
  for _ in $(seq 60); do curl -sf -o /dev/null http://localhost:3100/login && break; sleep 2; done
fi

# The e2e money specs delete their payments, refunds and receipts when they finish. While the local database has no
# payment, make a few through the app's own screens (shots.mjs --money) on that suite's leftover "Moneyback" students.
if [ "$(q "select count(*) from payment")" = 0 ]; then
  MONEY_IDS=$($DB -c "select e.id from enrolment e join application a on a.id = e.application_id where a.student_name like 'Moneyback %' and e.status = 'approved' order by a.student_name limit 5" | tr -d '\r' | paste -sd, -)
  MONEY_IDS="$MONEY_IDS" node docs/ui-audit/tools/shots.mjs --money
fi

APP_APPROVED=$(q "select a.id from application a join enrolment e on e.application_id = a.id where a.status = 'approved' and e.status = 'approved' and exists (select 1 from document d where d.enrolment_id = e.id and d.kind = 'admission_letter') order by a.submitted_at desc limit 1")
ENROLLED=$(q "select e.id from enrolment e where e.status = 'enrolled' and e.division_id is not null and e.application_id is not null order by e.allocated_at desc nulls last limit 1")
DIVROW=$(q "select d.id || ' ' || d.institution_id || ' ' || d.grade_id from division d order by (select count(*) from enrolment e where e.division_id = d.id) desc limit 1")
PAYROW=$(q "select p.enrolment_id || ' ' || p.id || ' ' || d.id from payment p join document d on d.payment_id = p.id and d.kind = 'receipt' where p.cancelled_at is null order by p.created_at desc limit 1")
# a student whose fees were lowered after paying and who has had no carry or refund since: F2 shows the term overpaid.
# F1's Overpaid tab cannot find them before the year starts (a term that is not due shows as "Not due" there).
OVERPAID=$(q "select n.enrolment_id from fee_change_note n where not exists (select 1 from refund r where r.enrolment_id = n.enrolment_id) and not exists (select 1 from term_entry t where t.enrolment_id = n.enrolment_id and t.kind = 'carry_out') and exists (select 1 from payment p where p.enrolment_id = n.enrolment_id and p.cancelled_at is null) order by n.created_at limit 1")
export APP_APPROVED ENROLLED OVERPAID
export DIVISION=$(echo "$DIVROW" | cut -d' ' -f1) DIV_INST=$(echo "$DIVROW" | cut -d' ' -f2) DIV_GRADE=$(echo "$DIVROW" | cut -d' ' -f3)
export PAID_ENROLMENT=$(echo "$PAYROW" | cut -d' ' -f1) PAYMENT=$(echo "$PAYROW" | cut -d' ' -f2) RECEIPT_DOC=$(echo "$PAYROW" | cut -d' ' -f3)
echo "approved=$APP_APPROVED enrolled=$ENROLLED division=$DIVISION paid=$PAID_ENROLMENT overpaid=$OVERPAID"

node docs/ui-audit/tools/shots.mjs "$OUT"
node docs/ui-audit/tools/shots.mjs "$OUT-375" --375
# re-registration needs a next school year with its fees, which the seed has not; last, so no other picture shows it
$DB <<'SQL' >/dev/null
with y as (
  insert into academic_year (institution_id, label, start_date, end_date, term_months)
  select id, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}' from institution
  where not exists (select 1 from academic_year where label = '2028-2029')
  returning id, institution_id)
insert into tuition_rate (institution_id, academic_year_id, program_id, grade_id, annual_new, annual_rereg)
select g.institution_id, y.id, g.program_id, g.id, 6500, 6000 from grade g join y on y.institution_id = g.institution_id;
insert into re_registration (student_id, enrolment_id, academic_year_id, institution_id, stays_by, stays_at, stays_note)
select e.student_id, e.id, n.id, n.institution_id, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', now(), 'Agreed with the father on 5 January.'
from enrolment e join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028'
join academic_year n on n.institution_id = e.institution_id and n.label = '2028-2029'
where e.status in ('approved', 'enrolled') and e.institution_id = '22222222-2222-4222-8222-222222222222'
order by e.id limit 1 on conflict do nothing;
SQL
MOVES_UP=$(q "select e.id from enrolment e join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028' where e.status in ('approved', 'enrolled') and e.institution_id = '22222222-2222-4222-8222-222222222222' and not exists (select 1 from re_registration r where r.enrolment_id = e.id) order by e.id limit 1")
export MOVES_UP

# the parent's side of it (Y3, Y4): this year's other fees next year too, the window open today, and a login, made as the
# accountant's above, for the family of one child asked
FAMILY=$(q "select f.id from enrolment e join student s on s.id = e.student_id join family f on f.id = s.family_id join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028' where e.id = '$MOVES_UP' and f.login_email is not null and exists (select 1 from guardian g where g.family_id = f.id)")
if [ -n "$FAMILY" ]; then
  $DB -v pw="$SEED_PASSWORD" -v family="$FAMILY" -v place="$MOVES_UP" <<'SQL' >/dev/null
insert into fee_type (institution_id, academic_year_id, name, charge_basis, applies_to, sort_order, is_active, month_mask, term)
select f.institution_id, n.id, f.name, f.charge_basis, f.applies_to, f.sort_order, f.is_active, f.month_mask, f.term
from fee_type f join academic_year t on t.id = f.academic_year_id and t.label = '2027-2028'
join academic_year n on n.institution_id = f.institution_id and n.label = '2028-2029' on conflict do nothing;
insert into fee_type_amount (fee_type_id, grade_id, amount)
select fn.id, a.grade_id, a.amount from fee_type_amount a join fee_type f on f.id = a.fee_type_id
join academic_year t on t.id = f.academic_year_id and t.label = '2027-2028'
join academic_year n on n.institution_id = f.institution_id and n.label = '2028-2029'
join fee_type fn on fn.academic_year_id = n.id and fn.name = f.name on conflict do nothing;
insert into transport_rate (institution_id, academic_year_id, area_id, monthly_fee)
select r.institution_id, n.id, r.area_id, r.monthly_fee from transport_rate r
join academic_year t on t.id = r.academic_year_id and t.label = '2027-2028'
join academic_year n on n.institution_id = r.institution_id and n.label = '2028-2029' on conflict do nothing;
update academic_year set rereg_opens = current_date - 1, rereg_closes = current_date + 30, rereg_opened_at = now() where label = '2028-2029';
insert into re_registration (student_id, enrolment_id, academic_year_id, institution_id, asked_at)
select e.student_id, e.id, n.id, n.institution_id, now() from enrolment e
join academic_year n on n.institution_id = e.institution_id and n.label = '2028-2029' where e.id = :'place' on conflict do nothing;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', 'acacacac-acac-4cac-8cac-acacacacacac', 'authenticated',
        'authenticated', 'family-' || :'family' || '@parents.raiz.invalid', extensions.crypt(:'pw', extensions.gen_salt('bf')),
        now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '') on conflict do nothing;
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
from auth.users u where u.id = 'acacacac-acac-4cac-8cac-acacacacacac'
  and not exists (select 1 from auth.identities i where i.user_id = u.id);
insert into family_login (family_id, user_id, invited_at, password_set_at)
values (:'family', 'acacacac-acac-4cac-8cac-acacacacacac', now(), now())
on conflict (family_id) do update set user_id = excluded.user_id, password_set_at = now(), closed_at = null;
SQL
  FAMILY_EMAIL=$(q "select login_email from family where id = '$FAMILY'")
  export FAMILY_EMAIL
  # what the office has to look at (Y5, Y6): five answers that wait, each a copy of the child's own form for the next
  # grade, one child who does not come back, and a parent reminded
  $DB <<'SQL' >/dev/null
create temp table sent as
select e.id as place, e.student_id, a.id as form, gen_random_uuid() as new_form, n.id as year, g.next_grade_id as grade,
  ng.program_id as program, s.admission_no as no, row_number() over (order by e.id) as i
from enrolment e join student s on s.id = e.student_id join application a on a.id = e.application_id
join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028'
join academic_year n on n.institution_id = e.institution_id and n.label = '2028-2029'
join next_grade g on g.grade_id = e.grade_id join grade ng on ng.id = g.next_grade_id and ng.institution_id = e.institution_id
where e.status in ('approved', 'enrolled') and e.institution_id = '22222222-2222-4222-8222-222222222222'
  and not exists (select 1 from re_registration r where r.student_id = e.student_id);
update student set photo_path = 'students/fictional/photo.jpg'
where photo_path is null and id in (select student_id from sent where i in (1, 2, 4, 5));
insert into application select (jsonb_populate_record(a, jsonb_build_object('id', x.new_form, 'reference', 'RZ-NEXT-' || x.i,
  'academic_year_id', x.year, 'grade_id', x.grade, 'program_id', x.program, 'admission_type', 're_registration',
  'status', 'submitted', 'student_id', x.student_id, 'fee_plan_id', null, 'admission_date', '2028-04-01', 'admission_no', x.no,
  'claimed_admission_no', x.no, 'sibling_claimed', x.i = 4, 'sibling_verdict', null, 'sibling_student_id', null,
  'sibling_verified_by', null, 'sibling_verified_at', null, 'photo_path', null, 'reviewed_by', null, 'decided_at', null,
  'submitted_at', now()))).* from sent x join application a on a.id = x.form where x.i <= 5;
insert into re_registration (student_id, enrolment_id, academic_year_id, institution_id, asked_at, answer, answered_by, answered_at,
  application_id, changed, reason, said_so, reminded_at)
select x.student_id, x.place, x.year, '22222222-2222-4222-8222-222222222222', now() - interval '2 days',
  case when i <= 5 then 're_register' when i = 6 then 'not_coming_back' end::re_registration_answer,
  case when i <= 6 then 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid end, case when i <= 6 then now() end,
  case when i <= 5 then x.new_form end,
  case when i = 1 then '{emirates_id}'::text[] when i = 4 then '{contacts,home}'::text[] when i <= 5 then '{}'::text[] end,
  case when i = 6 then 'Moving to another city' end, case when i = 6 then 'The mother, by phone' end,
  case when i = 7 then now() - interval '1 day' end
from sent x where i <= 7 on conflict do nothing;
SQL
fi

# next year's classes and buses (Y7, Y8): the children of the fullest grade in one class of this year, three classes of
# next year, and next year's place, copied from this year's, for those of them who were not asked; one has a class
# already, one keeps a place on a bus
$DB <<'SQL' >/dev/null
create temp table k as
select e.grade_id, e.program_id, e.academic_year_id as year, n.id as next, g.next_grade_id as up, ng.program_id as up_program,
  gen_random_uuid() as id, gen_random_uuid() as next_id
from enrolment e join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028'
join academic_year n on n.institution_id = e.institution_id and n.label = '2028-2029'
join next_grade g on g.grade_id = e.grade_id join grade ng on ng.id = g.next_grade_id and ng.institution_id = e.institution_id
where e.status in ('approved', 'enrolled') and e.institution_id = '22222222-2222-4222-8222-222222222222'
group by 1, 2, 3, 4, 5, 6 order by count(*) desc limit 1;
insert into division (id, institution_id, academic_year_id, program_id, grade_id, name, capacity)
select id, '22222222-2222-4222-8222-222222222222'::uuid, year, program_id, grade_id, 'K', 25 from k
union all select next_id, '22222222-2222-4222-8222-222222222222', next, up_program, up, 'K', 25 from k
union all select gen_random_uuid(), '22222222-2222-4222-8222-222222222222', next, up_program, up, 'L', 25 from k
union all select gen_random_uuid(), '22222222-2222-4222-8222-222222222222', next, program_id, grade_id, 'K', 25 from k;
update enrolment e set status = 'enrolled', division_id = k.id from k
where e.grade_id = k.grade_id and e.academic_year_id = k.year and e.status in ('approved', 'enrolled');
create temp table goes as
select e.id as place, e.student_id, e.fee_plan_id as was_plan, gen_random_uuid() as plan, gen_random_uuid() as new_place,
  k.next, k.up, k.up_program, k.next_id, row_number() over (order by e.id) as i
from k join enrolment e on e.division_id = k.id
where not exists (select 1 from re_registration r where r.student_id = e.student_id);
insert into fee_plan select (jsonb_populate_record(p, jsonb_build_object('id', x.plan, 'academic_year_id', x.next,
  'grade_id', x.up, 'admission_type', 're_registration', 'months_from', '2028-04-01'))).*
from goes x join fee_plan p on p.id = x.was_plan;
insert into fee_plan_line select (jsonb_populate_record(l, jsonb_build_object('id', gen_random_uuid(), 'fee_plan_id', x.plan))).*
from goes x join fee_plan_line l on l.fee_plan_id = x.was_plan and l.kind in ('tuition', 'transport');
insert into enrolment select (jsonb_populate_record(e, jsonb_build_object('id', x.new_place, 'academic_year_id', x.next,
  'grade_id', x.up, 'program_id', x.up_program, 'admission_type', 're_registration', 'admission_date', '2028-04-01',
  'application_id', null, 'fee_plan_id', x.plan, 'status', case when i = 1 then 'enrolled' else 'approved' end,
  'division_id', case when i = 1 then x.next_id end))).*
from goes x join enrolment e on e.id = x.place;
insert into bus_place (enrolment_id, institution_id, academic_year_id, route_id, area_id, position, first_day, added_by)
select e.id, e.institution_id, e.academic_year_id, r.route_id, e.area_id, 1, '2028-04-01', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
from goes x join enrolment e on e.id = x.new_place and e.transport_opt_in join bus_route_area r on r.area_id = e.area_id
join bus_route b on b.id = r.route_id and b.removed_at is null order by x.i limit 1;
SQL
MOVE=$(q "select a.id || ' ' || b.id from division a join academic_year t on t.id = a.academic_year_id and t.label = '2027-2028' join next_grade g on g.grade_id = a.grade_id join division b on b.grade_id = g.next_grade_id and b.name = 'K' join academic_year n on n.id = b.academic_year_id and n.label = '2028-2029' where a.name = 'K' limit 1")
export MOVE_FROM=${MOVE% *} MOVE_TO=${MOVE#* }

# the year's end (Y9, Y10): one child whose year is completed with nobody answering, as the morning after leaves them, and
# one the e2e suite withdrew, who has the leaving certificate
WAITS=$(q "select e.id from enrolment e join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028' where e.status in ('approved', 'enrolled') and e.institution_id = '22222222-2222-4222-8222-222222222222' and e.id <> '$MOVES_UP' and not exists (select 1 from re_registration r where r.enrolment_id = e.id and r.answer is not null) and not exists (select 1 from enrolment o where o.student_id = e.student_id and o.id <> e.id and o.status in ('approved', 'enrolled')) order by e.id limit 1")
if [ -n "$WAITS" ]; then
  $DB -v place="$WAITS" <<'SQL' >/dev/null
update enrolment set status = 'completed', status_effective_date = '2028-03-31', status_reason = null where id = :'place';
update academic_year set closed_at = now() where label = '2027-2028';
SQL
fi
LEFT=$(q "select d.enrolment_id from document d join enrolment e on e.id = d.enrolment_id where d.kind = 'leaving_certificate' and e.status = 'withdrawn' order by d.generated_at desc limit 1")
export WAITS LEFT

# fees over two years (Y11): the last year that is over still owed, by the family's child at Raiz Global and by three others
$DB -v place="$MOVES_UP" <<'SQL' >/dev/null
create temp table owed as
select student_id, gen_random_uuid() as plan, y.id as year, y.institution_id as at, y.start_date, y.end_date, y.term_months,
  o.amount, (select g.id from grade g where g.institution_id = y.institution_id order by g.sequence desc limit 1) as grade
from (select student_id, '11111111-1111-4111-8111-111111111111'::uuid as at, 540 as amount from enrolment where id = :'place'
  union all (select e.student_id, e.institution_id, 3200 from enrolment e join academic_year t on t.id = e.academic_year_id and t.label = '2027-2028'
    where e.id <> :'place' and e.institution_id = '22222222-2222-4222-8222-222222222222'
      and not exists (select 1 from enrolment b join academic_year c on c.id = b.academic_year_id and c.label = '2025-2026' where b.student_id = e.student_id)
    order by e.id limit 3)) o
join academic_year y on y.institution_id = o.at and y.label = '2025-2026';
insert into fee_plan (id, institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from, term_months)
select plan, at, year, grade, 'new', now(), start_date, term_months from owed;
insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
select plan, 'tuition', 'Tuition fee', 'termly', amount, amount, 0 from owed;
insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type, admission_date,
  fee_plan_id, status, status_effective_date)
select o.student_id, o.year, o.at, g.program_id, o.grade, 'new', o.start_date, o.plan, 'completed', o.end_date
from owed o join grade g on g.id = o.grade;
SQL

node docs/ui-audit/tools/shots.mjs "$OUT" --after
node docs/ui-audit/tools/shots.mjs "$OUT-375" --375 --after
