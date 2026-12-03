import { z } from "zod";
import { ROLES } from "@/lib/authz";

export const loginInput = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export const inviteInput = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(ROLES, "Choose a role"), // the invite opens on "Choose…" (Q20 A)
  institutionIds: z.array(z.string().uuid()).default([]),
});
export type InviteInput = z.infer<typeof inviteInput>;

/** Staff passwords: at least 12 characters (architecture §4), at most 72 (bcrypt's limit). */
export const setPasswordInput = z
  .object({
    password: z.string().min(12, "Use at least 12 characters.").max(72, "Use at most 72 characters."),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "The two passwords do not match." });

export const forgotPasswordInput = z.object({ email: z.string().trim().email() });

/** The link in an invite or password-reset email (supabase/templates): /auth/confirm?token_hash=…&type=… */
export const confirmLinkInput = z.object({
  token_hash: z.string().min(1).max(256),
  type: z.enum(["invite", "recovery"]),
});
