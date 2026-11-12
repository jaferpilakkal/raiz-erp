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
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
from auth.users u where u.email like '%@raiz.test';

insert into public.user_profile (user_id, full_name, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Demo Super Admin', 'super_admin'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Demo Admission Officer', 'admission_officer'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Demo Academic Coordinator', 'academic_coordinator');

insert into public.staff_access (user_id, institution_id) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222');
