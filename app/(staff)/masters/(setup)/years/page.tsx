import { asc } from "drizzle-orm";
import { cardTable } from "@/components/Card";
import { choiceClass, inputClass } from "@/components/Field";
import { chip } from "@/components/StatusBadge";
import { LockSection } from "@/components/LockSection";
import { saveYearsAction } from "@/lib/actions/masters";
import { unlockAction } from "@/lib/actions/unlock";
import { db } from "@/lib/db/client";
import { academicYear } from "@/lib/db/schema";
import { DateText } from "@/components/ui/date-text";
import { formatYear } from "@/lib/format";

export default async function YearsPage() {
  const years = await db().select().from(academicYear).orderBy(asc(academicYear.startDate));
  return (
    <LockSection
      title="Academic years"
      onUnlock={unlockAction.bind(null, "masters", "years")}
      onSave={saveYearsAction}
      view={
        <table className={cardTable}>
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
              <tr key={y.id} className="border-t">
                <td className="font-medium">{formatYear(y.label)}</td>
                <td>
                  <DateText value={y.startDate} />
                </td>
                <td>
                  <DateText value={y.endDate} />
                </td>
                <td>{y.isCurrent && <span className={chip("ok")}>Current</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
      fields={
        <table className={`${cardTable} [&_tr:hover]:bg-transparent`}>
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
                  <label className={choiceClass}>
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
