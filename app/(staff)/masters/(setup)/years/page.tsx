import { asc } from "drizzle-orm";
import { inputClass } from "@/components/Field";
import { LockSection } from "@/components/LockSection";
import { saveYearsAction } from "@/lib/actions/masters";
import { db } from "@/lib/db/client";
import { academicYear } from "@/lib/db/schema";

export default async function YearsPage() {
  const years = await db().select().from(academicYear).orderBy(asc(academicYear.startDate));
  return (
    <LockSection
      title="Academic years"
      onSave={saveYearsAction}
      view={
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th>Year</th>
              <th>Starts</th>
              <th>Ends</th>
              <th>Current</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.id}>
                <td className="font-medium">{y.label}</td>
                <td>{y.startDate}</td>
                <td>{y.endDate}</td>
                <td>{y.isCurrent ? "Current" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
      fields={
        <table className="w-full text-left text-sm">
          <tbody>
            {years.map((y) => (
              <tr key={y.id}>
                <td>
                  <input
                    name={`label.${y.id}`}
                    defaultValue={y.label}
                    aria-label="Year"
                    required
                    className={inputClass}
                  />
                </td>
                <td>
                  <input
                    name={`startDate.${y.id}`}
                    defaultValue={y.startDate}
                    aria-label="Starts"
                    type="date"
                    className={inputClass}
                  />
                </td>
                <td>
                  <input
                    name={`endDate.${y.id}`}
                    defaultValue={y.endDate}
                    aria-label="Ends"
                    type="date"
                    className={inputClass}
                  />
                </td>
                <td>
                  <label>
                    <input type="radio" name="current" value={y.id} defaultChecked={y.isCurrent} /> Current
                  </label>
                </td>
              </tr>
            ))}
            <tr>
              <td>
                <input
                  name="newYear.label"
                  placeholder="+ Year, e.g. 2028-2029"
                  aria-label="New year"
                  className={inputClass}
                />
              </td>
              <td>
                <input name="newYear.startDate" aria-label="New year starts" type="date" className={inputClass} />
              </td>
              <td>
                <input name="newYear.endDate" aria-label="New year ends" type="date" className={inputClass} />
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      }
    />
  );
}
