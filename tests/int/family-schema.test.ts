import "./setup";
import { readdirSync, readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { family, guardian } from "@/lib/db/schema";
import { newFamily } from "./family";
import { broken } from "./forms";

// Stage 4 task 1.1: what the database holds a family to, and the filling of the migration `s4_family` on rows of its own.
const migrations = "supabase/migrations";
const file = readdirSync(migrations).find((f) => f.endsWith("_s4_family.sql"))!;
const source = readFileSync(`${migrations}/${file}`, "utf8");
const marked = source.split("-- fill:")[1]!.split("-- fill ends")[0]!;
// the rest of the marker's own line is a comment
const fill = marked.slice(marked.indexOf("\n") + 1).split("--> statement-breakpoint");
const stop = /DO \$\$[\s\S]*?END \$\$/.exec(source)![0];

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("a family in the database", () => {
  const email = `family-schema-${uid(1)}@example.com`;
  afterAll(async () => {
    await db().execute(sql`delete from family where login_email = ${email}`);
  });

  it("is one per login email, which is small and trimmed", async () => {
    await newFamily({ loginEmail: email });
    expect(await broken(db().insert(family).values({ loginEmail: email }))).toBe("family_login_email");
    for (const loginEmail of ["Upper@example.com", " spaced@example.com", ""])
      expect(await broken(db().insert(family).values({ loginEmail })), loginEmail).toBe(
        "family_login_email_normalised",
      );
  });

  it("has one father and one mother, and no parent is without it", async () => {
    const familyId = await newFamily();
    const father = { familyId, relation: "father" as const, fullName: "Fictional Father" };
    await db().insert(guardian).values(father);
    expect(await broken(db().insert(guardian).values(father))).toBe("guardian_family_relation");
    expect(
      await broken(
        db()
          .insert(guardian)
          .values({ ...father, familyId: uid(2) }),
      ),
    ).toBe("guardian_family_id_family_id_fk");
  });
});

type Child = {
  id: string;
  email: string | null;
  villa: string | null;
  /** When the child's years were approved; null for one carried over. */
  approved: (string | null)[];
};
const child = (n: number, over: Partial<Child> = {}): Child => ({
  id: uid(n),
  email: null,
  villa: null,
  approved: [],
  ...over,
});
type Parent = { child: number; relation: "father" | "mother"; mobile: string };

/** The migration's own statements on temp tables of the same names; what became of each child and each parent. */
async function filled(children: Child[], parents: Parent[]) {
  const rollback = new Error("rollback");
  let got: { kids: Record<string, string | null>[]; parents: Record<string, string>[] } = { kids: [], parents: [] };
  await db()
    .transaction(async (tx) => {
      // pg_temp is searched first, so the statements read and write these
      for (const table of [
        sql`family (id uuid, login_email text, villa_details text, version int default 1)`,
        sql`student (id uuid, email text, villa_details text, family_id uuid)`,
        sql`guardian (id uuid default gen_random_uuid(), student_id uuid, relation text, mobile text, family_id uuid)`,
        sql`enrolment (student_id uuid, approved_at timestamptz)`,
      ])
        await tx.execute(sql`create temp table ${table} on commit drop`);
      for (const c of children) {
        await tx.execute(sql`insert into student values (${c.id}, ${c.email}, ${c.villa})`);
        for (const at of c.approved) await tx.execute(sql`insert into enrolment values (${c.id}, ${at}::timestamptz)`);
      }
      for (const p of parents)
        await tx.execute(
          sql`insert into guardian (student_id, relation, mobile) values (${uid(p.child)}, ${p.relation}, ${p.mobile})`,
        );
      for (const statement of fill) await tx.execute(sql.raw(statement));
      got = {
        kids: await tx.execute(sql`select s.id, f.id as family, f.login_email as email, f.villa_details as villa
          from pg_temp.student s join pg_temp.family f on f.id = s.family_id order by s.id`),
        parents: await tx.execute(sql`select family_id as family, relation, mobile from pg_temp.guardian
          order by mobile`),
      };
      throw rollback;
    })
    .catch((e) => {
      if (e !== rollback) throw e;
    });
  return got;
}

describe("the filling of the families", () => {
  it("joins one email's children, whatever its case, and gives a child without one a family of its own", async () => {
    const { kids, parents } = await filled(
      [
        // brother and sister at two institutions, the younger approved later
        child(1, { email: "Home@Example.com ", villa: "Villa 1", approved: ["2026-01-01"] }),
        child(2, { email: "home@example.com", villa: "Villa 2", approved: ["2026-05-01"] }),
        child(3, { email: "  " }),
        child(4),
      ],
      [
        { child: 1, relation: "father", mobile: "1-old" },
        { child: 1, relation: "mother", mobile: "1-mother" }, // only the older child names her
        { child: 2, relation: "father", mobile: "2-new" },
        { child: 4, relation: "father", mobile: "4" },
      ],
    );
    const [a, b, c, d] = kids;
    expect([a!.family, c!.family === d!.family, c!.family === a!.family]).toEqual([b!.family, false, false]);
    expect(kids.map((k) => [k.email, k.villa])).toEqual([
      ["home@example.com", "Villa 2"],
      ["home@example.com", "Villa 2"],
      [null, null],
      [null, null],
    ]);
    expect(parents.map((p) => [p.family, p.relation, p.mobile])).toEqual([
      [a!.family, "mother", "1-mother"],
      [a!.family, "father", "2-new"],
      [d!.family, "father", "4"],
    ]);
  });

  it("takes the home of the newest-approved child that gives one, one carried over coming last", async () => {
    const { kids } = await filled(
      [
        child(1, { email: "a@example.com", villa: "Carried over" }),
        child(2, { email: "a@example.com", villa: "Approved", approved: ["2025-01-01", "2026-01-01"] }),
        child(3, { email: "a@example.com", villa: " ", approved: ["2026-06-01"] }),
      ],
      [],
    );
    expect(kids.map((k) => k.villa)).toEqual(["Approved", "Approved", "Approved"]);
  });

  it("stops, with a count, when a child would have no family", async () => {
    const onOwn = sql.raw(stop.replaceAll("public.student", "pg_temp.student"));
    const attempt = (familyId: string | null) =>
      db().transaction(async (tx) => {
        await tx.execute(sql`create temp table student (family_id uuid) on commit drop`);
        await tx.execute(sql`insert into student values (${familyId}), (${uid(1)})`);
        await tx.execute(onOwn);
      });
    await attempt(uid(2));
    await expect(attempt(null)).rejects.toMatchObject({
      cause: { message: "1 students have no family: nothing is changed" },
    });
  });
});
