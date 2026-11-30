-- Supabase's security advisor (go-live B4, 30 Nov 2026): the one function without a fixed search_path. The same
-- setting as the other trigger functions; the body is unchanged.
ALTER FUNCTION public.change_log_immutable() SET search_path = public, pg_temp;
