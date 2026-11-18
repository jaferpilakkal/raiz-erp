import { describe, expect, it } from "vitest";
import { checkTarget, inviteLink, parseCli } from "../ops/create-staff";

const REF = "abcdefghijklmnopqrst";
const OTHER = "zzzzzzzzzzzzzzzzzzzz";
const API = `https://${REF}.supabase.co`;
const POOLER = `postgresql://postgres.${REF}:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`;
const LOCAL_API = "http://127.0.0.1:44321";
const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:44322/postgres";

describe("parseCli", () => {
  const ok = [
    "--email",
    "a@b.test",
    "--name",
    "Fictional Person",
    "--role",
    "admission_officer",
    "--site",
    "https://x.test",
  ];

  it("reads every flag and splits the institution codes", () => {
    expect(parseCli([...ok, "--institutions", "RZG,RLC", "--confirm", REF])).toEqual({
      email: "a@b.test",
      name: "Fictional Person",
      role: "admission_officer",
      institutions: ["RZG", "RLC"],
      site: "https://x.test",
      confirm: REF,
    });
  });

  it("has no institutions and no confirm unless given", () => {
    expect(parseCli(ok)).toMatchObject({ institutions: [], confirm: undefined });
  });

  it.each(["--email", "--name", "--role", "--site"])("refuses a missing %s", (flag) => {
    const i = ok.indexOf(flag);
    expect(() => parseCli([...ok.slice(0, i), ...ok.slice(i + 2)])).toThrow(flag);
  });

  it("refuses a flag it does not know, so a typo cannot be ignored", () => {
    expect(() => parseCli([...ok, "--institution", "RZG"])).toThrow();
  });
});

describe("checkTarget", () => {
  it("lets the local stack through without --confirm", () => {
    expect(() => checkTarget(LOCAL_API, LOCAL_DB, undefined)).not.toThrow();
  });

  it("lets a project through when --confirm is its ref and the database URL names the same project", () => {
    expect(() => checkTarget(API, POOLER, REF)).not.toThrow();
  });

  it("refuses a project without --confirm, or with another ref", () => {
    expect(() => checkTarget(API, POOLER, undefined)).toThrow("--confirm");
    expect(() => checkTarget(API, POOLER, OTHER)).toThrow("--confirm");
  });

  it("refuses a database URL of another project: the Auth user and the profile would land in two projects", () => {
    expect(() => checkTarget(API, POOLER.replace(REF, OTHER), REF)).toThrow("DATABASE_URL");
  });

  it("refuses a project paired with a local database, and a local API paired with a remote database", () => {
    expect(() => checkTarget(API, LOCAL_DB, REF)).toThrow("DATABASE_URL");
    expect(() => checkTarget(LOCAL_API, POOLER, undefined)).toThrow("DATABASE_URL");
  });

  it("refuses an API address that is neither a Supabase project nor the local stack", () => {
    expect(() => checkTarget("https://example.com", POOLER, REF)).toThrow("SUPABASE_URL");
    expect(() => checkTarget("", POOLER, REF)).toThrow("SUPABASE_URL");
  });

  it("refuses a database URL that is missing or not a URL", () => {
    expect(() => checkTarget(API, "", REF)).toThrow("DATABASE_URL");
    expect(() => checkTarget(API, "postgresql://u:p@host:notaport/db", REF)).toThrow("DATABASE_URL");
  });
});

describe("inviteLink", () => {
  it("builds the address /auth/confirm opens, whatever the site's trailing slash", () => {
    expect(inviteLink("https://admissions.example.test/", "tok")).toBe(
      "https://admissions.example.test/auth/confirm?token_hash=tok&type=invite",
    );
    expect(inviteLink("https://admissions.example.test", "a b")).toBe(
      "https://admissions.example.test/auth/confirm?token_hash=a%20b&type=invite",
    );
  });
});
