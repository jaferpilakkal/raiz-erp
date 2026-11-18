-- Fictional seed data only. Local development and tests; never run against a remote database.
-- Staff password for all three users (local only): Test-pass-12345

insert into public.institution (id, name, short_code, is_main, trade_licence_no, address) values
  ('11111111-1111-4111-8111-111111111111', 'Raiz Global', 'RZG', true,  'TL-DEMO-0001', 'Example Street, Abu Dhabi'),
  ('22222222-2222-4222-8222-222222222222', 'Raiz Learning Centre', 'RLC', false, 'TL-DEMO-0002', 'Example Avenue, Abu Dhabi');

insert into public.academic_year (id, label, start_date, end_date, is_current) values
  ('33333333-3333-4333-8333-333333333333', '2027-2028', '2027-09-01', '2028-06-30', true);

-- Three fictional staff: super admin, admission officer (Raiz Global), academic coordinator (Raiz Learning Centre).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated',
   'admin@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated',
   'officer@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'authenticated', 'authenticated',
   'coordinator@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  -- M3: two more officers so scope can be tested: Raiz Learning Centre only, and both institutions
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'authenticated', 'authenticated',
   'officer.lc@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'authenticated', 'authenticated',
   'officer.both@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
from auth.users u where u.email like '%@raiz.test';

insert into public.user_profile (user_id, full_name, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Demo Super Admin', 'super_admin'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Demo Admission Officer', 'admission_officer'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Demo Academic Coordinator', 'academic_coordinator'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Demo Officer (Learning Centre)', 'admission_officer'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Demo Officer (Both)', 'admission_officer');

insert into public.staff_access (user_id, institution_id) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '22222222-2222-4222-8222-222222222222'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '11111111-1111-4111-8111-111111111111'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '22222222-2222-4222-8222-222222222222'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222');

-- M2 masters: programs, grades and the AY 2027–2028 fee structure. Figures are the FEE QUOTATIONS sheet
-- (requirements §4.5); fee figures are not family data. The wireframe's "Exam fee" / "Robotics club" are not seeded.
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

-- Transport zones (Raiz Learning Centre; Raiz Global's transport is an open client question, requirements §6 Q7).
create temp table zones (name text, monthly int);
insert into zones values ('Baniyas', 330), ('Al Wathba', 380), ('Shawamekh', 380), ('Shamkha', 480), ('Al Falah', 480),
  ('Riyad City', 480), ('MBZ / Shabiya', 480), ('Samha / Shahama', 650);
insert into public.area (name) select name from zones;
insert into public.transport_rate (institution_id, academic_year_id, area_id, monthly_fee)
select '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', a.id, z.monthly
from zones z join public.area a on a.name = z.name;

-- M4 (ADR-015): fictional pupils already at Raiz (the carry-over of slice 8), so the sibling search and the admission
-- number rule have students to find. Names are the wireframe's fictional families. Enrolled in AY 2026–2027.
insert into public.academic_year (id, label, start_date, end_date, is_current) values
  ('33333333-3333-4333-8333-333333333332', '2026-2027', '2026-09-01', '2027-06-30', false);

insert into public.student (id, admission_no, full_name, dob, gender, status) values
  ('66666666-6666-4666-8666-666666666601', 'RZ-2023-044', 'Omar Rahman', '2012-02-10', 'boy', 'active'),
  ('66666666-6666-4666-8666-666666666602', 'RZ-2024-118', 'Aisha Rahman', '2014-05-14', 'girl', 'active'),
  ('66666666-6666-4666-8666-666666666603', 'RZ-2025-067', 'Riya Menon', '2022-01-20', 'girl', 'active'),
  ('66666666-6666-4666-8666-666666666604', 'RZ-2022-015', 'Leo Fernandes', '2015-09-03', 'boy', 'withdrawn');

-- M5: every enrolment has its own fee plan. These pupils' 2026–2027 fees predate the system, so their plans are
-- frozen and hold no lines.
create temp table carried (id uuid, plan uuid, inst text, grade text, status text);
insert into carried values
  ('66666666-6666-4666-8666-666666666601', '77777777-7777-4777-8777-777777777701', 'RLC', 'GRADE-9', 'enrolled'),
  ('66666666-6666-4666-8666-666666666602', '77777777-7777-4777-8777-777777777702', 'RLC', 'GRADE-6', 'enrolled'),
  ('66666666-6666-4666-8666-666666666603', '77777777-7777-4777-8777-777777777703', 'RZG', 'KG-1', 'enrolled'),
  ('66666666-6666-4666-8666-666666666604', '77777777-7777-4777-8777-777777777704', 'RLC', 'GRADE-4', 'withdrawn');

insert into public.fee_plan (id, institution_id, academic_year_id, grade_id, admission_type, frozen_at)
select c.plan, i.id, '33333333-3333-4333-8333-333333333332', g.id, 're_registration', now()
from carried c
join public.institution i on i.short_code = c.inst
join public.institution_program ip on ip.institution_id = i.id
join public.grade g on g.program_id = ip.program_id and g.name = c.grade;

-- M9: a withdrawn enrolment says why and from when.
insert into public.enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, status, fee_plan_id,
  status_reason, status_effective_date)
select c.id, '33333333-3333-4333-8333-333333333332', i.id, g.program_id, g.id, c.status::public.enrolment_status, c.plan,
  case when c.status = 'withdrawn' then 'Family moved to another emirate' end,
  case when c.status = 'withdrawn' then date '2027-01-15' end
from carried c
join public.institution i on i.short_code = c.inst
join public.institution_program ip on ip.institution_id = i.id
join public.grade g on g.program_id = ip.program_id and g.name = c.grade;

-- M7: class teachers are names without a login (requirements §5). Fictional, the first from the wireframe's screen 8.
insert into public.staff_member (institution_id, full_name) values
  ('22222222-2222-4222-8222-222222222222', 'Ms. Fathima Noor'),
  ('22222222-2222-4222-8222-222222222222', 'Mr. Joseph Thomas'),
  ('11111111-1111-4111-8111-111111111111', 'Ms. Sara Ali');
