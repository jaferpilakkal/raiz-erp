import { z } from "zod";

export const loginInput = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export const inviteInput = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(["super_admin", "admission_officer", "academic_coordinator"]),
  institutionIds: z.array(z.string().uuid()).default([]),
});
export type InviteInput = z.infer<typeof inviteInput>;
