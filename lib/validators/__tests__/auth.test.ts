import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/authz";
import { confirmLinkInput, inviteInput, setPasswordInput } from "../auth";

describe("setPasswordInput", () => {
  const ok = "a-long-enough-pass";
  it("takes 12 to 72 characters typed the same twice", () => {
    expect(setPasswordInput.safeParse({ password: ok, confirm: ok }).success).toBe(true);
  });
  it.each([
    ["11 characters", "a".repeat(11), "a".repeat(11), "at least 12"],
    ["73 characters", "a".repeat(73), "a".repeat(73), "at most 72"],
    ["two different entries", ok, `${ok}x`, "do not match"],
  ])("refuses %s", (_, password, confirm, message) => {
    const r = setPasswordInput.safeParse({ password, confirm });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toContain(message);
  });
});

describe("confirmLinkInput", () => {
  it("takes an invite or a recovery link", () => {
    expect(confirmLinkInput.safeParse({ token_hash: "abc", type: "invite" }).success).toBe(true);
    expect(confirmLinkInput.safeParse({ token_hash: "abc", type: "recovery" }).success).toBe(true);
  });
  it.each([
    ["no token", { token_hash: null, type: "invite" }],
    ["another link type", { token_hash: "abc", type: "signup" }],
    ["an email change", { token_hash: "abc", type: "email_change" }],
  ])("refuses %s", (_, link) => expect(confirmLinkInput.safeParse(link).success).toBe(false));
});

describe("inviteInput", () => {
  it("takes every role of ROLES, the accountant included, and no other", () => {
    const invite = (role: string) => inviteInput.safeParse({ email: "sam@raiz.test", fullName: "Sam Example", role });
    for (const role of ROLES) expect(invite(role).success).toBe(true);
    expect(invite("teacher").success).toBe(false);
  });
});
