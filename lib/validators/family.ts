import { z } from "zod";
import { setPasswordInput } from "./auth";

// small and trimmed, as `family.login_email` is kept
const email = z.string().trim().toLowerCase().pipe(z.email());

export const familySignInInput = z.object({ email, password: z.string().min(1) });
export const familyForgotPasswordInput = z.object({ email });
/** A link's token (32 bytes, base64url) with the password chosen, by the staff passwords' rules. */
export const choosePasswordInput = setPasswordInput.safeExtend({ token: z.string().regex(/^[\w-]{43}$/) });
