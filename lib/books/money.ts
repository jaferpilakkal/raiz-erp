const MAX_FILS = 99_999_999_99;

/** A typed amount in fils: "1,000.00", "50" or "50.5". Null for nothing, a minus, a third decimal or over 99,999,999.99. */
export function filsFrom(text: string): number | null {
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const fils = Number(m[1]!.replaceAll(",", "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return fils <= MAX_FILS ? fils : null;
}

/** 5% VAT on an amount before VAT, in fils, halves up. */
export const vatOf = (beforeVat: number) => Math.round(beforeVat / 20);

/**
 * A bill's two amounts, typed before VAT or as the total with it (the client, 18 Dec 2026). From the total the VAT is
 * what the amount before it leaves, so the two always come to what was typed. A VAT `corrected` to match the bill stands.
 */
export function withTick(typed: { beforeVat: number } | { total: number }, tick: boolean, corrected?: number) {
  if ("beforeVat" in typed) return { ...typed, vat: tick ? (corrected ?? vatOf(typed.beforeVat)) : 0 };
  const vat = tick ? (corrected ?? typed.total - Math.round((typed.total * 100) / 105)) : 0;
  return { beforeVat: Math.max(typed.total - vat, 0), vat };
}
