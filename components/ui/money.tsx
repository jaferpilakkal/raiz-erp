import { Empty } from "@/components/ui/empty";
import { formatAed, formatFils, formatMoney } from "@/lib/format";

/**
 * Money on screen (plan §5): whole dirhams "AED 2,700", never wrapping, in tabular digits. `bare` drops the currency
 * for a column headed "(AED)"; `fils` is for VAT lines and the books ("AED 1,544.76"); none gives the empty mark.
 */
export function Money({ value, bare, fils }: { value: number | null | undefined; bare?: boolean; fils?: boolean }) {
  if (value == null) return <Empty />;
  const text = fils
    ? `${value < 0 ? "−" : ""}${bare ? "" : "AED "}${formatFils(Math.abs(value))}`
    : bare
      ? formatAed(value)
      : formatMoney(value);
  return <span className="whitespace-nowrap tabular-nums">{text}</span>;
}
