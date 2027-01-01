-- Fictional seed data only. Local development and tests; never run against a remote database.
-- Staff password for every user (local only): Test-pass-12345

-- The institutions, the year and the fee structure come from migration m9b_masters. Fictional details for local use:
update public.institution set trade_licence_no = 'TL-DEMO-0001', address = 'Example Street, Abu Dhabi', phone = '+971500000101' where short_code = 'RZG';
update public.institution set trade_licence_no = 'TL-DEMO-0002', address = 'Example Avenue, Abu Dhabi', phone = '+97125550102' where short_code = 'RLC';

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
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  -- roles plan: an institution admin of Raiz Learning Centre only
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'authenticated', 'authenticated',
   'admin.lc@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  -- M18: the HR officer of Raiz Learning Centre only
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999999', 'authenticated', 'authenticated',
   'hr.lc@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  -- M20: the transport coordinator of Raiz Learning Centre only
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888888', 'authenticated', 'authenticated',
   'transport.lc@raiz.test', extensions.crypt('Test-pass-12345', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
from auth.users u where u.email like '%@raiz.test';

insert into public.user_profile (user_id, full_name, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Demo Super Admin', 'super_admin'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Demo Admission Officer', null),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Demo Academic Coordinator', null),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Demo Officer (Learning Centre)', null),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Demo Officer (Both)', null),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Demo Institution Admin (Learning Centre)', null),
  ('99999999-9999-4999-8999-999999999999', 'Demo HR (Learning Centre)', null),
  ('88888888-8888-4888-8888-888888888888', 'Hari Example', null);

insert into public.staff_access (user_id, institution_id, role) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '22222222-2222-4222-8222-222222222222', 'admission_officer'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '11111111-1111-4111-8111-111111111111', 'admission_officer'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '22222222-2222-4222-8222-222222222222', 'admission_officer'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'admission_officer'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222', 'academic_coordinator'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', '22222222-2222-4222-8222-222222222222', 'institution_admin'),
  ('99999999-9999-4999-8999-999999999999', '22222222-2222-4222-8222-222222222222', 'hr'),
  ('88888888-8888-4888-8888-888888888888', '22222222-2222-4222-8222-222222222222', 'transport_coordinator');

-- M4 (ADR-015): fictional pupils already at Raiz (the carry-over of slice 8), so the sibling search and the admission
-- number rule have students to find. Names are the wireframe's fictional families. Enrolled in AY 2025–2026, each in
-- their own institution's year: 2026–2027 stays without children, as in production, so the pages open on 2027–2028.
insert into public.academic_year (id, institution_id, label, start_date, end_date, term_months) values
  ('33333333-3333-4333-8333-333333333331', '11111111-1111-4111-8111-111111111111', '2025-2026', '2025-04-01', '2026-03-31', '{7,480,3584}'),
  ('33333333-3333-4333-8333-333333333332', '22222222-2222-4222-8222-222222222222', '2025-2026', '2025-04-01', '2026-03-31', '{7,480,3584}');

-- no email on record, so a family of its own for each and no login (stage 4, gap 2)
insert into public.family (id) values
  ('55555555-5555-4555-8555-555555555601'), ('55555555-5555-4555-8555-555555555602'),
  ('55555555-5555-4555-8555-555555555603'), ('55555555-5555-4555-8555-555555555604');
insert into public.student (id, family_id, admission_no, full_name, dob, gender, status) values
  ('66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555601', 'RZ-2023-044', 'Omar Rahman', '2012-02-10', 'boy', 'active'),
  ('66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555602', 'RZ-2024-118', 'Aisha Rahman', '2014-05-14', 'girl', 'active'),
  ('66666666-6666-4666-8666-666666666603', '55555555-5555-4555-8555-555555555603', 'RZ-2025-067', 'Riya Menon', '2022-01-20', 'girl', 'active'),
  ('66666666-6666-4666-8666-666666666604', '55555555-5555-4555-8555-555555555604', 'RZ-2022-015', 'Leo Fernandes', '2015-09-03', 'boy', 'withdrawn');

-- M5: every enrolment has its own fee plan. These pupils' 2025–2026 fees predate the system, so their plans are
-- frozen and hold no lines.
create temp table carried (id uuid, plan uuid, inst text, grade text, status text);
insert into carried values
  ('66666666-6666-4666-8666-666666666601', '77777777-7777-4777-8777-777777777701', 'RLC', 'GRADE-9', 'enrolled'),
  ('66666666-6666-4666-8666-666666666602', '77777777-7777-4777-8777-777777777702', 'RLC', 'GRADE-6', 'enrolled'),
  ('66666666-6666-4666-8666-666666666603', '77777777-7777-4777-8777-777777777703', 'RZG', 'KG-1', 'enrolled'),
  ('66666666-6666-4666-8666-666666666604', '77777777-7777-4777-8777-777777777704', 'RLC', 'GRADE-4', 'withdrawn');

insert into public.fee_plan (id, institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from,
  term_months)
select c.plan, i.id, y.id, g.id, 're_registration', now(), y.start_date, y.term_months
from carried c
join public.institution i on i.short_code = c.inst
join public.academic_year y on y.institution_id = i.id and y.label = '2025-2026'
join public.grade g on g.institution_id = i.id and g.name = c.grade;

-- M9: a withdrawn enrolment says why and from when.
insert into public.enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, status, fee_plan_id,
  status_reason, status_effective_date)
select c.id, y.id, i.id, g.program_id, g.id, c.status::public.enrolment_status, c.plan,
  case when c.status = 'withdrawn' then 'Family moved to another emirate' end,
  case when c.status = 'withdrawn' then date '2026-01-15' end
from carried c
join public.institution i on i.short_code = c.inst
join public.academic_year y on y.institution_id = i.id and y.label = '2025-2026'
join public.grade g on g.institution_id = i.id and g.name = c.grade;

-- M7: class teachers are names without a login (requirements §5). Fictional, the first from the wireframe's screen 8.
with teacher (institution_id, full_name) as (values
  ('22222222-2222-4222-8222-222222222222'::uuid, 'Ms. Fathima Noor'),
  ('22222222-2222-4222-8222-222222222222'::uuid, 'Mr. Joseph Thomas'),
  ('11111111-1111-4111-8111-111111111111'::uuid, 'Ms. Sara Ali')),
person as (insert into public.staff_member (full_name) select full_name from teacher returning id, full_name)
insert into public.staff_employment (staff_id, institution_id)
select person.id, teacher.institution_id from person join teacher using (full_name);

-- The built-in accounts under their new names, as a new institution has them. The two institutions on the live site keep
-- their old names until the owner has said yes to renaming them, which is a migration of its own.
select public.book_account_names(id) from public.institution;
