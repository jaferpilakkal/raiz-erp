-- The Data API stays off (ADR-002), but Supabase leaves its service running, pointed at a schema that does not exist:
-- one error in the Postgres log every 32 seconds. This gives it an empty schema to find, Supabase's own workaround:
-- https://supabase.com/kb/troubleshooting/schema-pg_pgrst_no_exposed_schemas-does-not-exist
-- Never put anything in this schema. "if not exists": the restore drill resets only public.
CREATE SCHEMA IF NOT EXISTS pgrst_no_exposed_schemas;--> statement-breakpoint
ALTER ROLE authenticator SET pgrst.db_schemas = 'pgrst_no_exposed_schemas';--> statement-breakpoint
NOTIFY pgrst;
