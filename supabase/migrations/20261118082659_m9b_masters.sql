-- Production masters (M9b, decision 4): the two institutions, AY 2027–2028, programs, grades and the fee structure
-- of the client's FEE QUOTATIONS sheet, and the transport zones. Moved here from supabase/seed.sql so production gets
-- them through db-push; the seed keeps only fictional staff and pupils. Fee figures are not family data. Open client
-- questions keep their defaults: KG re-registration tuition 6,000 (requirements §6 Q12), Raiz Global transport
-- (Q7). Trade licence numbers and addresses are left empty: the client enters them on screen 10 (go-live B8).
insert into public.institution (id, name, short_code, is_main) values
  ('11111111-1111-4111-8111-111111111111', 'Raiz Global', 'RZG', true),
  ('22222222-2222-4222-8222-222222222222', 'Raiz Learning Centre', 'RLC', false);

insert into public.academic_year (id, label, start_date, end_date, is_current) values
  ('33333333-3333-4333-8333-333333333333', '2027-2028', '2027-09-01', '2028-06-30', true);

insert into public.program (id, name) values
  ('44444444-4444-4444-8444-444444444444', 'Raiz Buds'),
  ('55555555-5555-4555-8555-555555555555', 'Raiz Junior Scholar');

insert into public.institution_program (institution_id, program_id) values
  ('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444'),
  ('22222222-2222-4222-8222-222222222222', '55555555-5555-4555-8555-555555555555');

insert into public.grade (program_id, name, sequence)
select '44444444-4444-4444-8444-444444444444'::uuid, g, n from unnest(array['PRE-KG', 'KG-1', 'KG-2']) with ordinality t(g, n)
union all
select '55555555-5555-4555-8555-555555555555'::uuid, 'GRADE-' || n, n from generate_series(1, 9) n;

insert into public.fee_type (institution_id, academic_year_id, name, charge_basis, applies_to, sort_order)
select i.id, '33333333-3333-4333-8333-333333333333', f.name, 'one_time', f.applies_to::public.fee_applies_to, f.sort_order
from public.institution i
cross join (values ('Registration', 'new_admissions', 1), ('Books & activity', 'all_in_grade', 2),
                   ('Uniform', 'all_in_grade', 3)) f(name, applies_to, sort_order);

create temp table sheet (inst text, grade text, reg int, books int, uniform int, tuition_new int, tuition_rereg int);
insert into sheet values
  ('RZG', 'PRE-KG', 200, 400, 300, 6000, 6000), ('RZG', 'KG-1', 200, 400, 300, 6000, 6000),
  ('RZG', 'KG-2', 200, 400, 300, 6000, 6000),
  ('RLC', 'GRADE-1', 200, 500, 300, 6500, 6000), ('RLC', 'GRADE-2', 200, 500, 300, 6500, 6000),
  ('RLC', 'GRADE-3', 200, 500, 350, 6500, 6000), ('RLC', 'GRADE-4', 200, 550, 350, 6500, 6000),
  ('RLC', 'GRADE-5', 200, 550, 350, 6500, 6000), ('RLC', 'GRADE-6', 200, 550, 350, 6500, 6000),
  ('RLC', 'GRADE-7', 200, 600, 350, 6800, 6300), ('RLC', 'GRADE-8', 200, 600, 400, 6800, 6300),
  ('RLC', 'GRADE-9', 200, 650, 400, 6800, 6300);

insert into public.tuition_rate (institution_id, academic_year_id, program_id, grade_id, annual_new, annual_rereg)
select i.id, '33333333-3333-4333-8333-333333333333', g.program_id, g.id, s.tuition_new, s.tuition_rereg
from sheet s
join public.institution i on i.short_code = s.inst
join public.institution_program ip on ip.institution_id = i.id
join public.grade g on g.program_id = ip.program_id and g.name = s.grade;

insert into public.fee_type_amount (fee_type_id, grade_id, amount)
select ft.id, g.id, x.amount
from sheet s
join public.institution i on i.short_code = s.inst
join public.institution_program ip on ip.institution_id = i.id
join public.grade g on g.program_id = ip.program_id and g.name = s.grade
cross join lateral (values ('Registration', s.reg), ('Books & activity', s.books), ('Uniform', s.uniform)) x(name, amount)
join public.fee_type ft on ft.institution_id = i.id and ft.name = x.name;

-- Transport zones (Raiz Learning Centre).
create temp table zones (name text, monthly int);
insert into zones values ('Baniyas', 330), ('Al Wathba', 380), ('Shawamekh', 380), ('Shamkha', 480), ('Al Falah', 480),
  ('Riyad City', 480), ('MBZ / Shabiya', 480), ('Samha / Shahama', 650);
insert into public.area (name) select name from zones;
insert into public.transport_rate (institution_id, academic_year_id, area_id, monthly_fee)
select '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', a.id, z.monthly
from zones z join public.area a on a.name = z.name;

drop table sheet;
drop table zones;
