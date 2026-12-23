import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/** Cookie-bound client for the signed-in staff member (anon key; server only). */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(env().SUPABASE_URL, env().SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // called from a Server Component; the proxy refreshes the session instead
        }
      },
    },
  });
}

/** Service-role client for admin calls (invite, ban). Never import from client code. `timeout` in ms: a call past it fails. */
export function supabaseAdmin(timeout?: number) {
  return createClient(env().SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    ...(timeout && {
      global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(timeout) }) },
    }),
  });
}
