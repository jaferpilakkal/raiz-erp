// Integration tests talk to the local Supabase stack (pnpm exec supabase start).
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@127.0.0.1:44322/postgres";
process.env.SUPABASE_URL ??= "http://127.0.0.1:44321";
process.env.SUPABASE_ANON_KEY ??= "local";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "local";
