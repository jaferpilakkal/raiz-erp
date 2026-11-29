// A staff account with no email and no signed-in super admin (docs/runbooks/go-live.md B10). Run by the owner, once
// per account, from their own terminal; it prints a one-time link for the person to set their password with.
// Env: DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY (the target project's; set in the shell, never in a file).
// Flags: --email --name --role (one of ROLES in lib/authz, e.g. accountant) --site (the app's address)
//        [--institutions RZG,RLC (short codes; required for every role but super_admin)] [--confirm <project ref>]
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { inviteInput } from "@/lib/validators/auth";

export type CliArgs = {
  email: string;
  name: string;
  role: string;
  institutions: string[];
  site: string;
  confirm?: string;
};

export function parseCli(argv: string[]): CliArgs {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: {
      email: { type: "string" },
      name: { type: "string" },
      role: { type: "string" },
      site: { type: "string" },
      institutions: { type: "string" },
      confirm: { type: "string" },
    },
  });
  for (const flag of ["email", "name", "role", "site"] as const) {
    if (!values[flag]) throw new Error(`Missing --${flag}`);
  }
  return {
    email: values.email!,
    name: values.name!,
    role: values.role!,
    site: values.site!,
    institutions: values.institutions ? values.institutions.split(",").map((c) => c.trim()) : [],
    confirm: values.confirm,
  };
}

const isLocal = (host: string) => host === "127.0.0.1" || host === "localhost";

/**
 * Refuses a target that is not clearly one project. A Supabase project must be named by --confirm, and the database
 * URL must name the same project: with the two apart, the Auth user would land in one project and its profile in
 * another. The local stack needs neither.
 */
export function checkTarget(supabaseUrl: string, databaseUrl: string, confirm: string | undefined): void {
  let api: URL;
  let dbUrl: URL;
  try {
    api = new URL(supabaseUrl);
  } catch {
    throw new Error("SUPABASE_URL is not set, or is not a URL.");
  }
  try {
    dbUrl = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL is not set, or is not a URL (percent-encode special characters in its password).");
  }
  if (isLocal(api.hostname)) {
    if (!isLocal(dbUrl.hostname))
      throw new Error("DATABASE_URL is not the local database that SUPABASE_URL points to.");
    return;
  }
  const ref = api.hostname.endsWith(".supabase.co") ? api.hostname.split(".")[0] : null;
  if (!ref) throw new Error("SUPABASE_URL is neither a Supabase project nor the local stack.");
  if (OFF_LIMITS.includes(ref)) throw new Error(`Project ${ref} is off-limits (CLAUDE.md): nothing runs against it.`);
  if (confirm !== ref) throw new Error(`Pass --confirm ${ref} to act on this project.`);
  if (!`${dbUrl.username}@${dbUrl.hostname}`.includes(ref)) {
    throw new Error(`DATABASE_URL does not name the project ${ref}.`);
  }
}

/** CLAUDE.md "One Supabase project": the paused Sydney project and the 2026 prototype are never touched. */
const OFF_LIMITS = ["rnnndjssawuvvqotqgte", "cbtmudxrfhymrbzdzpag"];

/** The address /auth/confirm opens: the token signs the person in once, then /set-password asks for a password. */
export function inviteLink(site: string, tokenHash: string): string {
  return `${site.replace(/\/+$/, "")}/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=invite`;
}

/** The whole run. Exported so the tests can drive it with the database and the account creation stood in. */
export async function main(argv: string[]): Promise<void> {
  process.env.SUPABASE_PUBLISHABLE_KEY ??= "not-used-by-this-script"; // lib/env requires it
  const args = parseCli(argv);
  checkTarget(process.env.SUPABASE_URL ?? "", process.env.DATABASE_URL ?? "", args.confirm);
  new URL(args.site); // a typo in the address would print a link that goes nowhere

  if (args.role === "super_admin" ? args.institutions.length : !args.institutions.length) {
    throw new Error(
      args.role === "super_admin"
        ? "A super admin sees every institution: leave out --institutions."
        : "Give --institutions, e.g. RZG,RLC: with none, the account would see nothing.",
    );
  }

  const { inArray } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  const { institution } = await import("@/lib/db/schema");
  const found = args.institutions.length
    ? await db().select().from(institution).where(inArray(institution.shortCode, args.institutions))
    : [];
  const unknown = args.institutions.filter((c) => !found.some((i) => i.shortCode === c));
  if (unknown.length) throw new Error(`Unknown institution code: ${unknown.join(", ")}.`);

  const parsed = inviteInput.safeParse({
    email: args.email,
    fullName: args.name,
    role: args.role,
    institutionIds: found.map((i) => i.id),
  });
  if (!parsed.success) throw new Error(`${parsed.error.issues[0].path.join(".")}: ${parsed.error.issues[0].message}`);
  const input = parsed.data;
  const { createStaffWithLink } = await import("@/lib/workflows/inviteStaff");
  const r = await createStaffWithLink(input);
  if (!r.ok) throw new Error(r.error.message);

  console.log(`Created ${input.role} ${input.email} (user ${r.data.userId}).`);
  console.log(
    `Send ${input.fullName} this link. It works once, for about an hour; whoever opens it first sets the password:`,
  );
  console.log(inviteLink(args.site, r.data.tokenHash));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2))
    .then(() => process.exit(0))
    .catch((e: unknown) => {
      console.error("create-staff failed:", e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
