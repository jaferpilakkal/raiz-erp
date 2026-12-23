import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chargeOf, createCheckout, filsOf, getCheckout, nomodOf, verify } from "..";

// Task 6.1. Nomod is never called: fetch is a stand-in, and every key and secret here is made up.
const SECRET = `whsec_${Buffer.from("a made-up signing secret").toString("base64")}`;
const NOW = new Date("2027-10-29T15:12:00Z");
const TS = String(NOW.getTime() / 1000);
const BODY = Buffer.from('{"type":"charge.completed"}');

const sign = (secret: string, id: string, ts: string, body: Buffer) =>
  `v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(`${id}.${ts}.`)
    .update(body)
    .digest("base64")}`;
const headers = (over: Record<string, string> = {}, body = BODY) =>
  new Headers({
    "svix-id": "msg_1",
    "svix-timestamp": TS,
    "svix-signature": sign(SECRET, "msg_1", TS, body),
    ...over,
  });

/** The webhook page's own example, with its amounts. */
const EXAMPLE = {
  event_id: "evt_1",
  object_id: "ch_abc",
  type: "charge.completed",
  data: {
    id: "ch_abc",
    reference_id: "5b0f7a3e-1d1c-4a3b-9b1a-2a9d0f6f7c11",
    status: "paid",
    total: "250.000",
    fee: "8.584",
    fee_tax: "0.409",
    net: "241.416",
    discount: "0.000",
    refund_total: "0.000",
    currency: "AED",
    customer: {},
    items: [],
    link: null,
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("the webhook's signature", () => {
  it("takes a right one", () => expect(verify(SECRET, headers(), BODY, NOW)).toBe(true));
  it("takes any of two while a secret rotates", () => {
    const old = sign(`whsec_${Buffer.from("an older one").toString("base64")}`, "msg_1", TS, BODY);
    const two = `${old} ${sign(SECRET, "msg_1", TS, BODY)}`;
    expect(verify(SECRET, headers({ "svix-signature": two }), BODY, NOW)).toBe(true);
  });
  it.each([
    ["a wrong one", { "svix-signature": "v1,d3Jvbmc=" }],
    ["another secret's", { "svix-signature": sign(`whsec_${Buffer.from("x").toString("base64")}`, "msg_1", TS, BODY) }],
    ["another message's id", { "svix-id": "msg_2" }],
    ["a version that is not v1", { "svix-signature": sign(SECRET, "msg_1", TS, BODY).replace("v1,", "v2,") }],
    ["no signature", { "svix-signature": "" }],
    ["no id", { "svix-id": "" }],
    ["no timestamp", { "svix-timestamp": "" }],
  ])("refuses %s", (_, over) => expect(verify(SECRET, headers(over), BODY, NOW)).toBe(false));
  it("refuses one older or newer than five minutes, and takes one just inside", () => {
    for (const [seconds, ok] of [
      [299, true],
      [-299, true],
      [301, false],
      [-301, false],
    ] as const)
      expect(verify(SECRET, headers(), BODY, new Date(NOW.getTime() + seconds * 1000)), `${seconds}`).toBe(ok);
  });
  it("refuses a changed byte in the body, and an empty secret", () => {
    const changed = Buffer.from(BODY);
    changed[2] = changed[2]! + 1;
    expect(verify(SECRET, headers(), changed, NOW)).toBe(false);
    expect(verify("whsec_", headers(), BODY, NOW)).toBe(false);
  });
});

describe("amounts", () => {
  it("reads strings and numbers as whole fils, by their digits", () => {
    expect([filsOf("250.000"), filsOf("1800.00"), filsOf(1800.5), filsOf("0.07"), filsOf(930)]).toEqual([
      25000, 180000, 180050, 7, 93000,
    ]);
    expect(filsOf("8.584", true)).toBe(858);
    expect(filsOf("8.585", true)).toBe(859);
  });
  it.each(["8.584", "1,800.00", "-5", "", "1e3", "abc"])("refuses %s", (v) => expect(() => filsOf(v)).toThrow());
});

describe("a charge.completed event", () => {
  it("reads the documentation's example: fee rounded half up, net the total less it", () => {
    expect(chargeOf(EXAMPLE)).toEqual({
      eventId: "evt_1",
      chargeId: "ch_abc",
      reference: "5b0f7a3e-1d1c-4a3b-9b1a-2a9d0f6f7c11",
      amountFils: 25000,
      currency: "AED",
      feeFils: 858,
      netFils: 24142,
      paidAt: null,
    });
  });
  it("takes a link made in Nomod (no reference, no fee), and refuses what it cannot read", () => {
    const data = { id: "x", total: 500, currency: "AED", payment_time: "2027-10-27T05:05:00Z" };
    expect(chargeOf({ event_id: "e", type: "charge.completed", data })).toMatchObject({
      reference: null,
      feeFils: null,
      netFils: null,
      paidAt: new Date("2027-10-27T05:05:00Z"),
    });
    expect(() => chargeOf({ ...EXAMPLE, data: { ...EXAMPLE.data, total: "250.001" } })).toThrow();
    expect(() => chargeOf({ ...EXAMPLE, data: {} })).toThrow();
    expect(() => chargeOf({ ...EXAMPLE, type: "charge.failed" })).toThrow();
  });
});

describe("another currency", () => {
  it("is rounded to fils rather than refused, so that it can wait for a person", () => {
    const data = { id: "x", total: "12.345", currency: "KWD" };
    expect(chargeOf({ event_id: "e", type: "charge.completed", data })).toMatchObject({
      amountFils: 1235,
      currency: "KWD",
    });
    expect(() => chargeOf({ event_id: "e", type: "charge.completed", data: { ...data, currency: "AED" } })).toThrow();
  });
});

describe("an institution's account", () => {
  const both = { NOMOD_KEY_RLC: "key-made-up", NOMOD_WEBHOOK_SECRET_RLC: SECRET };
  it("needs both its key and its secret, and only its own", () => {
    expect(nomodOf("RLC", both)).toMatchObject({ key: "key-made-up", api: "https://api.nomod.com/v1" });
    expect(nomodOf("RZG", both)).toBeNull();
    expect(nomodOf("RLC", { NOMOD_KEY_RLC: "key-made-up" })).toBeNull();
    expect(nomodOf("RLC", { NOMOD_WEBHOOK_SECRET_RLC: SECRET })).toBeNull();
  });
  it("drops spaces around a key or a secret, and uses neither with a space or a line break inside", () => {
    const pasted = { NOMOD_KEY_RLC: " key-made-up\n", NOMOD_WEBHOOK_SECRET_RLC: `${SECRET} ` };
    expect(nomodOf("RLC", pasted)).toMatchObject({ key: "key-made-up", secret: SECRET });
    for (const key of ["key made-up", "key\nmade-up", "   "])
      expect(nomodOf("RLC", { ...both, NOMOD_KEY_RLC: key })).toBeNull();
    expect(nomodOf("RLC", { ...both, NOMOD_WEBHOOK_SECRET_RLC: "whsec_a b" })).toBeNull();
  });
  it("is only ever pointed at a stand-in of this machine", () => {
    expect(nomodOf("RLC", { ...both, NOMOD_API_URL: "http://127.0.0.1:3199" })!.api).toBe("http://127.0.0.1:3199");
    expect(nomodOf("RLC", { ...both, NOMOD_API_URL: "https://example.com" })!.api).toBe("https://api.nomod.com/v1");
    vi.stubEnv("VERCEL", "1");
    expect(nomodOf("RLC", { ...both, NOMOD_API_URL: "http://127.0.0.1:3199" })!.api).toBe("https://api.nomod.com/v1");
    vi.unstubAllEnvs();
  });
});

describe("the checkout", () => {
  const nomod = { key: "key-made-up", secret: SECRET, api: "https://api.nomod.com/v1" };
  const back = { success: "https://s", failure: "https://f", cancelled: "https://c" };
  const answer = (body: unknown, status = 200) => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      Response.json(body, { status }),
    );
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  const make = () => createCheckout(nomod, { reference: "r-1", amountFils: 180000, institution: "Example", back });

  it("asks for the amount in dirhams with nobody's details", async () => {
    const fetch = answer({ id: "c-1", url: "https://pay.nomod.com/c-1" });
    expect(await make()).toEqual({ id: "c-1", url: "https://pay.nomod.com/c-1" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.nomod.com/v1/checkout");
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ reference_id: "r-1", amount: "1800.00", currency: "AED", success_url: "https://s" });
    expect(body.items).toEqual([
      expect.objectContaining({ name: "School fees, Example", quantity: 1, net_amount: "1800.00" }),
    ]);
    expect(Object.keys(body)).not.toContain("customer");
  });
  it.each([
    "http://pay.nomod.com/c",
    "https://nomod.com.example.com/c",
    "https://evilnomod.com/c",
    "https://example.com/c",
    "javascript:alert(1)",
  ])("refuses to send a payer to %s", async (url) => {
    answer({ id: "c-1", url });
    await expect(make()).rejects.toThrow();
  });
  it("fails when Nomod refuses", async () => {
    answer({ error: { code: "not_authenticated" } }, 401);
    await expect(make()).rejects.toThrow("401");
  });
  it("reads a paid checkout, naming its charge only when that is plain", async () => {
    const base = { status: "paid", amount: 1800, currency: "AED", reference_id: "r-1" };
    answer({ ...base, charges: [{ id: "ch_1", amount: 1800, status: "anything" }] });
    expect(await getCheckout(nomod, "c-1")).toMatchObject({ paid: true, chargeId: "ch_1", amountFils: 180000 });
    answer({
      ...base,
      charges: [
        { id: "ch_0", status: "failed" },
        { id: "ch_1", status: "succeeded" },
      ],
    });
    expect((await getCheckout(nomod, "c-1")).chargeId).toBe("ch_1");
    answer({
      ...base,
      charges: [
        { id: "ch_0", status: "x" },
        { id: "ch_1", status: "y" },
      ],
    });
    expect((await getCheckout(nomod, "c-1")).chargeId).toBeNull();
    answer({ ...base, status: "created", charges: [] });
    expect((await getCheckout(nomod, "c-1")).paid).toBe(false);
  });
});
