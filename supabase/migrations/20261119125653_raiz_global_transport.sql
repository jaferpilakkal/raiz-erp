-- Raiz Global's transport: the same zones and monthly fees as Raiz Learning Centre (owner's answer to requirements §6
-- Q7, 19 Nov 2026). Copies every rate Raiz Learning Centre has, year by year, that Raiz Global lacks; a zone Raiz Global
-- already prices is left as it is.
insert into public.transport_rate (institution_id, academic_year_id, area_id, monthly_fee)
select '11111111-1111-4111-8111-111111111111', r.academic_year_id, r.area_id, r.monthly_fee
from public.transport_rate r
where r.institution_id = '22222222-2222-4222-8222-222222222222'
on conflict (institution_id, academic_year_id, area_id) do nothing;
