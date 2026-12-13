import { z } from "zod";
import { filsFrom } from "@/lib/books/money";
import { OPENING_KINDS, type OpeningKind } from "@/lib/books/opening";

// The Accounts portal's forms (plan M17). Amounts arrive as typed ("1,000.00") and leave as integer fils.

const id = z.uuid();
const text = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, `Keep it under ${max} characters`);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .default("")
    .transform((s) => s || undefined);
const amount = (mayBeNone: boolean) =>
  z
    .string()
    .trim()
    .default("")
    .transform((s, ctx) => {
      const n = s ? filsFrom(s) : 0;
      if (n || (mayBeNone && n === 0)) return n;
      ctx.addIssue({ code: "custom", message: "Enter each amount in dirhams, like 1,000.00" });
      return z.NEVER;
    });

export const openingInput = z.object({
  institutionId: id,
  goLive: z.iso.date("Choose the day Accounts starts on"),
  /** The opening entry the form was filled from; empty before the first save. */
  replaces: z
    .union([z.literal(""), id])
    .default("")
    .transform((s) => s || null),
  /** By account: cash, the banks and petty-cash boxes, VAT to reclaim and VAT owed. */
  balance: z.record(id, amount(true)).default({}),
  row: z
    .record(
      z.string(),
      z
        .object({
          kind: z.enum(Object.keys(OPENING_KINDS) as [OpeningKind, ...OpeningKind[]]),
          who: optional(120),
          what: optional(160),
          amount: amount(false),
          dueOn: z
            .union([z.literal(""), z.iso.date()])
            .default("")
            .transform((s) => s || undefined),
        })
        .superRefine((r, ctx) => {
          if (OPENING_KINDS[r.kind].who && !r.who)
            ctx.addIssue({ code: "custom", path: ["who"], message: "Say who each bill, debt and deposit is with" });
        }),
    )
    .default({})
    .transform((rows) => Object.values(rows)),
});
export type OpeningInput = z.output<typeof openingInput>;

const name = text(80, "Enter each name");
/** Rows of one list behind the switch: names by id, and the ids whose box is ticked. */
const list = {
  institutionId: id,
  name: z.record(id, name).default({}),
  active: z.record(id, z.literal("on")).default({}),
};

export const moneyAccountsInput = z
  .object({
    ...list,
    holder: z.record(id, name).default({}),
    newBank: optional(80),
    newBox: optional(80),
    newBoxHolder: optional(80),
  })
  .superRefine((d, ctx) => {
    if (d.newBox && !d.newBoxHolder)
      ctx.addIssue({ code: "custom", path: ["newBoxHolder"], message: "Say who holds the petty-cash box" });
    if (d.newBoxHolder && !d.newBox)
      ctx.addIssue({ code: "custom", path: ["newBox"], message: "Give the petty-cash box a name" });
  });
export type MoneyAccountsInput = z.output<typeof moneyAccountsInput>;

export const namesInput = z.object({ ...list, newName: optional(80) });
export type NamesInput = z.output<typeof namesInput>;
