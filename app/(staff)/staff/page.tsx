"use client";

import { useActionState } from "react";
import { inviteStaffAction } from "@/lib/actions/auth";

export default function StaffInvitePage() {
  const [state, action, pending] = useActionState(inviteStaffAction, undefined);
  return (
    <form action={action} className="flex max-w-sm flex-col gap-3">
      <h1 className="text-xl font-semibold">Invite staff</h1>
      <input name="email" type="email" placeholder="Email" required className="rounded border px-3 py-2" />
      <input name="fullName" placeholder="Full name" required className="rounded border px-3 py-2" />
      <select name="role" className="rounded border px-3 py-2">
        <option value="admission_officer">Admission Officer</option>
        <option value="academic_coordinator">Academic Coordinator</option>
        <option value="super_admin">Super Admin</option>
      </select>
      {state?.ok === false && <p role="alert">{state.error.message}</p>}
      {state?.ok && <p>Invite sent.</p>}
      <button disabled={pending} className="rounded bg-black px-3 py-2 text-white disabled:opacity-50">
        Send invite
      </button>
    </form>
  );
}
