import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/auth/supabase";
import { confirmLinkInput } from "@/lib/validators/auth";

/**
 * The link in an invite or password-reset email: checks the one-time token, which opens a session, then sends the
 * staff member to /set-password. An expired, used or malformed link goes to /forgot-password to ask for a new one.
 * shortcut: a GET, so a mail scanner that opens links could use the token up first; if that happens with the
 * client's mail, put a "Continue" button (POST) in front of the check.
 */
export async function GET(request: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const q = request.nextUrl.searchParams;
  const link = confirmLinkInput.safeParse({ token_hash: q.get("token_hash"), type: q.get("type") });
  if (!link.success) return to("/forgot-password?expired=1");
  const { error } = await (await supabaseServer()).auth.verifyOtp(link.data);
  return to(error ? "/forgot-password?expired=1" : "/set-password");
}
