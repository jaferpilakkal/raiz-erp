-- UAT finding F1 (30 Nov 2026): screen 10 marked Raiz Global "main". The wireframe (screen 10, "Raiz Learning Centre
-- main") and requirements §4.1 make Raiz Learning Centre the main institution; m9b_masters had set it the other way.
-- A label only (nothing else reads is_main); the audit trigger records the change with no actor, as other migrations.
UPDATE public.institution SET is_main = (short_code = 'RLC') WHERE short_code IN ('RLC', 'RZG');
