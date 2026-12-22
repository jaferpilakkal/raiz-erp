// The words the Teachers pages use for a leave (T3, T4). Pure.

/** HR's decision as the coordinator sees it: never the amount. */
export function leaveState(decision: "paid_medical" | "paid_special" | "unpaid" | null) {
  if (decision === null) return { role: "warning", label: "To verify" } as const;
  if (decision === "unpaid") return { role: "neutral", label: "Unpaid" } as const;
  return { role: "success", label: "Paid" } as const;
}

export const leaveKind = (l: { from: string; to: string; half: boolean; long: boolean }) =>
  l.long ? "Long leave" : l.half ? "Half day" : l.from === l.to ? "Full day" : "Full days";
