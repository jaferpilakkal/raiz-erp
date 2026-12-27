import { checkouts, cleanOnline, event, NOW, openForMoney, receiptsMade, webhook } from "./online";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LinkGone } from "@/components/family/link";
import type { PayRow } from "@/components/family/pay";
import { db } from "@/lib/db/client";
import { familyFees } from "@/lib/db/family/fees";
import { countToMatch, openLink, paymentsToMatch } from "@/lib/db/online";
import { institution } from "@/lib/db/schema";
import { createPayLink, markPaidBack, matchPayment, startPayment } from "@/lib/workflows/collection/online";
import { saveInstitution } from "@/lib/workflows/masters";
import { ADMIN, pupil } from "./books";
import { OFFICER, RLC, RZG } from "./forms";
import { clearNumbers } from "./money";
import { portal } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 PR 6: what the parent's actions and pages, the link, and the office refuse.
const session = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/auth/supabase", async (original) => ({
  ...(await original<typeof import("@/lib/auth/supabase")>()),
  supabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: session.user } }) } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { payAction, payByLinkAction } = await import("@/lib/actions/family-pay");
const { default: FamilyPaymentPage } = await import("@/app/(family)/family/pay/[id]/page");
const { default: FamilyPayPage } = await import("@/app/(family)/family/(home)/pay/page");
const { default: PayLinkPage } = await import("@/app/pay/[token]/page");
const { default: LinkPaymentPage } = await import("@/app/pay/done/[id]/page");

const TAG = `s4no-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const officer = authUserFor(OFFICER, "admission_officer", RLC);
let restore: () => Promise<void>;
let n = 0;

async function family() {
  const email = `${++n}.${TAG}@example.com`;
  const child = await p.admit(email, { studentName: `Child ${TAG} ${n}` });
  const userId = await p.signIn(child.familyId);
  return { child, user: { userId, familyId: child.familyId, email, name: null } };
}
type Family = Awaited<ReturnType<typeof family>>;
const owes = async (f: Family) => (await familyFees(f.user, DAY)).pending;
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const pay = (amount: number, institutionId = RLC) =>
  payAction(undefined, form({ institutionId, what: "all", amount: String(amount) }));
/** Where a redirect or a "not found" thrown by Next points. */
const thrown = (work: Promise<unknown>) =>
  work.then(
    () => "",
    (e: { digest?: string }) => e.digest ?? String(e),
  );
const page = (id: string) => FamilyPaymentPage({ params: Promise.resolve({ id }) });
const linkPage = (id: string) =>
  LinkPaymentPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
const lastId = () => checkouts.at(-1)!.body.reference_id;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  restore = await openForMoney();
  await clearNumbers(RLC);
}, 60_000);
beforeEach(() => {
  vi.setSystemTime(NOW);
  session.user = null;
});
afterAll(async () => {
  await cleanOnline();
  await p.cleanup();
  await restore();
  await clearNumbers(RLC);
  vi.useRealTimers();
});

describe("Continue to Nomod", () => {
  it("is nobody's without a family's open login: no session, a member of staff, a closed login", async () => {
    const [mine, left] = [await family(), await family()];
    const made = checkouts.length;
    for (const user of [null, { id: OFFICER }]) {
      session.user = user;
      expect(await thrown(pay(await owes(mine)))).toContain("/family/sign-in");
    }
    await p.withdraw(left.child, "2027-09-30");
    const amount = await owes(left);
    await p.pay(left.child, amount, 1);
    session.user = { id: left.user.userId };
    expect(await thrown(pay(amount))).toContain("/family/sign-in");
    expect(checkouts).toHaveLength(made);
  });

  it("asks nothing for an institution posted by hand where the family has no child", async () => {
    const f = await family();
    session.user = { id: f.user.userId };
    const made = checkouts.length;
    const amount = await owes(f);
    expect(await pay(amount, RZG)).toMatchObject({ ok: false, error: { code: "nothing" } });
    expect(await pay(amount, crypto.randomUUID())).toMatchObject({ ok: false, error: { code: "off" } });
    expect(await pay(amount + 1)).toMatchObject({ ok: false, error: { code: "changed" } });
    expect(checkouts).toHaveLength(made);
    expect(await thrown(pay(amount))).toContain("NEXT_REDIRECT");
    expect(checkouts).toHaveLength(made + 1);
  });

  it("an old link and an unknown one start nothing; a link starts ten an hour", async () => {
    const id = await pupil(RLC, `Link ${TAG}`);
    const made = await createPayLink(officer, { enrolmentId: id, what: "all" });
    if (!made.ok) throw new Error(made.code);
    const token = made.url.split("/pay/")[1]!;
    const before = checkouts.length;
    for (const wrong of ["A".repeat(43), "nothing"])
      expect(await payByLinkAction(wrong, undefined, form({ amount: "6300" }))).toMatchObject({
        error: { code: "gone" },
      });
    vi.setSystemTime(new Date(NOW.getTime() + 31 * 86_400_000));
    expect(await payByLinkAction(token, undefined, form({ amount: "6300" }))).toMatchObject({
      error: { code: "gone" },
    });
    vi.setSystemTime(NOW);
    expect(checkouts).toHaveLength(before);

    const link = (await openLink(token))!;
    const back = (x: string) => ({ success: x, failure: x, cancelled: x });
    const start = () => startPayment({ link }, { institutionId: RLC, what: "all", amount: 6300 }, back);
    for (let i = 0; i < 10; i++) expect((await start()).ok, `${i}`).toBe(true);
    expect(await start()).toMatchObject({ ok: false, code: "busy" });
  });

  it("never tells Nomod the link", async () => {
    const id = await pupil(RLC, `Told ${TAG}`);
    const made = await createPayLink(officer, { enrolmentId: id, what: "all" });
    if (!made.ok) throw new Error(made.code);
    const token = made.url.split("/pay/")[1]!;
    expect(await thrown(payByLinkAction(token, undefined, form({ amount: "6300" })))).toContain("NEXT_REDIRECT");
    const sent = checkouts.at(-1)!.body;
    expect(JSON.stringify(sent)).not.toContain(token);
    expect(sent.success_url).toMatch(new RegExp(`/pay/done/${sent.reference_id}$`));
  });
});

describe("two children of one first name", () => {
  it("have their whole names on the payment page and on a payment link", async () => {
    const f = await family();
    const names = [`Child ${TAG} ${n}`, `Child Second ${TAG}`];
    const second = await p.admit(f.user.email, { studentName: names[1], dob: "2016-06-06" });
    session.user = { id: f.user.userId };
    const asked = await FamilyPayPage({ searchParams: Promise.resolve({ institution: RLC, what: "all" }) });
    expect(asked.props.rows.map((r: PayRow) => r.name).sort()).toEqual([...names].sort());
    session.user = null; // a link has no login
    const made = await createPayLink(officer, { enrolmentId: second.enrolmentId, what: "all" });
    if (!made.ok) throw new Error(made.code);
    const link = await PayLinkPage({ params: Promise.resolve({ token: made.url.split("/pay/")[1]! }) });
    expect(link.props.children.props.rows.map((r: PayRow) => r.name)).toEqual([names[1]]);
  });
});

describe("the page a payer comes back to", () => {
  it("is the family's own payment only, and the link's is a link's payment only", async () => {
    const [mine, theirs] = [await family(), await family()];
    session.user = { id: mine.user.userId };
    await thrown(pay(await owes(mine)));
    const id = lastId();
    session.user = { id: theirs.user.userId };
    expect(await thrown(page(id))).toContain("404");
    expect(await thrown(page("not-an-id"))).toContain("404");
    session.user = null;
    expect(await thrown(page(id))).toContain("/family/sign-in");
    for (const x of [id, crypto.randomUUID(), "not-an-id"]) expect((await linkPage(x)).type).toBe(LinkGone);
  });

  it("shows no receipt of a child who is not the family's", async () => {
    const [mine, theirs] = [await family(), await family()];
    session.user = { id: mine.user.userId };
    await thrown(pay(await owes(mine)));
    const id = lastId();
    await webhook(event("100.000", id)); // not the amount asked: the office decides
    expect((await matchPayment(officer, { id, enrolmentId: theirs.child.enrolmentId })).ok).toBe(true);
    const [made] = await receiptsMade(id);
    const [{ d }] = await db().execute<{ d: string }>(sql`select id as d from document where payment_id = ${made!.id}`);
    // the page as React would draw it, each object once (an element can point back at itself)
    const seen = new WeakSet();
    const shown = JSON.stringify(await page(id), (_, v: unknown) => {
      if (typeof v !== "object" || v === null) return v;
      if (seen.has(v)) return undefined;
      seen.add(v);
      return v;
    });
    expect(shown).toContain("Back to Fees"); // the page was drawn
    expect(shown).not.toContain(d);
    expect(shown).not.toContain(made!.receiptNo);
  });
});

describe("the other institution's staff and settings", () => {
  it("who may refund elsewhere neither sees nor marks paid back", async () => {
    await webhook(event("500.000", null));
    const [{ id }] = await db().execute<{ id: string }>(
      sql`select id from online_payment where status = 'to_match' and why = 'not_ours' order by created_at desc limit 1`,
    );
    const elsewhere = authUserFor(OFFICER, "accountant", RZG);
    expect((await paymentsToMatch(elsewhere)).map((r) => r.id)).not.toContain(id);
    expect(await countToMatch(elsewhere)).toBe(0);
    expect(await markPaidBack(elsewhere, id)).toEqual({ ok: false, code: "out_of_scope" });
    expect(await countToMatch(authUserFor(OFFICER, "accountant", RLC))).toBeGreaterThan(0);
  });

  it("a short code with a Nomod account is not changed in Masters", async () => {
    const [was] = await db().select().from(institution).where(eq(institution.id, RLC));
    const r = await saveInstitution(ADMIN.id, {
      id: RLC,
      name: was!.name,
      shortCode: "RLX",
      admissionNoFormat: was!.admissionNoFormat,
      admissionNoStart: was!.admissionNoStart,
    });
    expect(r).toMatchObject({ ok: false, error: { code: "nomod_code", message: expect.stringContaining("RLC") } });
    const [now] = await db().select().from(institution).where(eq(institution.id, RLC));
    expect(now).toEqual(was);
  });
});
