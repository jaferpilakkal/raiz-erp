import { SalaryFields } from "@/components/hr/SalaryFields";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { HrListItem, Salary } from "@/lib/db/hr/staff";
import { formatMonth } from "@/lib/format";
import { monthsFrom } from "@/lib/hr/days";

/** The months a new salary may start from: a year back, as far as the joining month, to a year ahead. */
function startMonths(joinedOn: string, now: string): string[] {
  const yearAgo = `${Number(now.slice(0, 4)) - 1}${now.slice(4, 7)}`;
  const first = joinedOn.slice(0, 7) > yearAgo ? joinedOn.slice(0, 7) : yearAgo;
  return monthsFrom(first, 25).filter((m) => m <= `${Number(now.slice(0, 4)) + 1}${now.slice(4, 7)}`);
}

/** A salary "from" a month (§3.3), on the profile and as the raise of an appraisal: filled with what it is today. */
export function NewSalary({
  salaries,
  lists,
  joinedOn,
  today,
}: {
  salaries: Salary[];
  lists: HrListItem[];
  joinedOn: string;
  today: string;
}) {
  const newest = salaries[0];
  const months = newest ? startMonths(joinedOn, today) : [joinedOn.slice(0, 7)]; // the first one starts with the person
  return (
    <>
      <Field label="From" required>
        <Select name="fromMonth" defaultValue={newest ? "" : months[0]} className="w-auto" required>
          <option value="">Choose</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {formatMonth(month)}
            </option>
          ))}
        </Select>
      </Field>
      <SalaryFields
        basic={newest?.basic}
        allowances={lists
          .filter((a) => a.kind === "allowance" && (a.isActive || newest?.allowances[a.id]))
          .map((a) => ({ ...a, amount: newest?.allowances[a.id] ?? 0 }))}
      />
    </>
  );
}
