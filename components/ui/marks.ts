import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Ban, Banknote, Landmark, Wallet } from "lucide-react";
import type { Mark } from "@/components/ui/table";
import type { Moved } from "@/lib/books/kinds";

// What a phone draws before an entry of a money list (`mark` on Table, ADR-064); the entry's own words say the same.

/** Which way the money went. An entry that touched no money account has none. */
export const MOVED: Record<Moved, Mark> = {
  in: { icon: ArrowDownLeft, role: "success" },
  out: { icon: ArrowUpRight, role: "neutral" },
  between: { icon: ArrowLeftRight, role: "info" },
};
/** What counts nowhere any more. */
export const CANCELLED: Mark = { icon: Ban, role: "danger" };

const ACCOUNT: Record<string, Mark> = {
  cash: { icon: Banknote, role: "neutral" },
  bank: { icon: Landmark, role: "neutral" },
};
/** A money account by its type: cash, a bank, or petty cash someone holds. */
export const accountMark = (type: string): Mark => ACCOUNT[type] ?? { icon: Wallet, role: "neutral" };
