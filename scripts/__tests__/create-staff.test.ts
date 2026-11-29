import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkTarget, inviteLink, main, parseCli } from "../ops/create-staff";

// main() runs with the account creation and the institutions table stood in, so a test can see whether an account
// would have been created: every refusal below must happen before createStaffWithLink is reached.
const { createStaffWithLink, institutions } = vi.hoisted(() => ({
  createStaffWithLink: vi.fn(),
  institutions: [] as { id: string; shortCode: string }[],
}));
vi.mock("@/lib/workflows/inviteStaff", () => ({ createStaffWithLink }));
vi.mock("@/lib/db/client", () => ({
  db: () => ({ select: () => ({ from: () => ({ where: async () => institutions }) }) }),
}));

const RZG_ID = "11111111-1111-4111-8111-111111111111"; // Raiz Global, as seeded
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

  it("refuses the two off-limits projects even when --confirm names them", () => {
    for (const ref of ["rnnndjssawuvvqotqgte", "cbtmudxrfhymrbzdzpag"])
      expect(() => checkTarget(API.replace(REF, ref), POOLER.replaceAll(REF, ref), ref)).toThrow("off-limits");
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

describe("main: who an account may be made for", () => {
  const argv = (...extra: string[]) => [
    "--email",
    "a@b.test",
    "--name",
    "Fictional Person",
    "--site",
    "https://x.test",
    ...extra,
  ];
  let printed: () => string;

  // main() loads drizzle and the schema on first use; under a full run that can pass a test's 5 s, so it is paid here
  beforeAll(async () => {
    await import("drizzle-orm");
    await import("@/lib/db/schema");
  }, 60_000);

  beforeEach(() => {
    createStaffWithLink.mockReset();
    institutions.length = 0;
    vi.stubEnv("SUPABASE_URL", LOCAL_API);
    vi.stubEnv("DATABASE_URL", LOCAL_DB);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    printed = () => log.mock.calls.flat().join("\n");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(["admission_officer", "academic_coordinator"])(
    "refuses %s with no institutions: that account would see nothing",
    async (role) => {
      await expect(main(argv("--role", role))).rejects.toThrow("--institutions");
      expect(createStaffWithLink).not.toHaveBeenCalled();
    },
  );

  it("refuses a super admin given institutions: a super admin sees every institution", async () => {
    await expect(main(argv("--role", "super_admin", "--institutions", "RZG"))).rejects.toThrow("every institution");
    expect(createStaffWithLink).not.toHaveBeenCalled();
  });

  it("refuses an institution code that does not exist", async () => {
    institutions.push({ id: RZG_ID, shortCode: "RZG" });
    await expect(main(argv("--role", "admission_officer", "--institutions", "RZG,NOPE"))).rejects.toThrow(
      "Unknown institution code: NOPE",
    );
    expect(createStaffWithLink).not.toHaveBeenCalled();
  });

  it("refuses a project it was not told to act on, and an invalid email or role", async () => {
    vi.stubEnv("SUPABASE_URL", API);
    vi.stubEnv("DATABASE_URL", POOLER);
    await expect(main(argv("--role", "super_admin"))).rejects.toThrow("--confirm");
    vi.stubEnv("SUPABASE_URL", LOCAL_API);
    vi.stubEnv("DATABASE_URL", LOCAL_DB);
    await expect(
      main(["--email", "nope", "--name", "X", "--site", "https://x.test", "--role", "super_admin"]),
    ).rejects.toThrow("email");
    await expect(main(argv("--role", "head_teacher", "--institutions", "RZG"))).rejects.toThrow();
    expect(createStaffWithLink).not.toHaveBeenCalled();
  });

  it("creates a super admin with no institutions and prints the link", async () => {
    createStaffWithLink.mockResolvedValue({ ok: true, data: { userId: "u1", tokenHash: "tok" } });
    await main(argv("--role", "super_admin"));
    expect(createStaffWithLink).toHaveBeenCalledWith({
      email: "a@b.test",
      fullName: "Fictional Person",
      role: "super_admin",
      institutionIds: [],
    });
    expect(printed()).toContain("https://x.test/auth/confirm?token_hash=tok&type=invite");
  });

  it("gives an officer the ids of the institutions asked for", async () => {
    institutions.push({ id: RZG_ID, shortCode: "RZG" });
    createStaffWithLink.mockResolvedValue({ ok: true, data: { userId: "u2", tokenHash: "tok2" } });
    await main(argv("--role", "admission_officer", "--institutions", "RZG"));
    expect(createStaffWithLink).toHaveBeenCalledWith({
      email: "a@b.test",
      fullName: "Fictional Person",
      role: "admission_officer",
      institutionIds: [RZG_ID],
    });
  });

  it("reports a failed creation and prints no link", async () => {
    createStaffWithLink.mockResolvedValue({
      ok: false,
      error: { code: "invite_failed", message: "already registered" },
    });
    await expect(main(argv("--role", "super_admin"))).rejects.toThrow("already registered");
    expect(printed()).not.toContain("/auth/confirm");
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
