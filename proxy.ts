import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Refreshes the Supabase session cookie on every request. Authorization itself happens in server actions. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

// a bus's phone and Nomod have no session to refresh (app/api/bus-position, app/api/nomod), nor do the two files
// of the no-internet page, nor the opening pages (`$` is "/"), nor the pictures of the brand, which must not wait for anything
export const config = {
  matcher: [
    "/((?!$|family/open|opening/|brand/|_next/static|_next/image|favicon.ico|sw.js|offline.html|api/bus-position|api/nomod).*)",
  ],
};
