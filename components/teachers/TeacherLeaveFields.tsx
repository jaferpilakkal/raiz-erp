"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import type { TeacherChoice } from "@/lib/db/teachers/leave";
import { actingClass } from "@/lib/teachers/classes";

/**
 * Add leave (T4): the teacher, whole days or half a day, and for a long leave of a class teacher who acts for them.
 */
export function TeacherLeaveFields({
  teachers,
  chosen = "",
  today,
}: {
  teachers: TeacherChoice[];
  chosen?: string;
  today: string;
}) {
  const [who, setWho] = useState(chosen);
  const [half, setHalf] = useState(false);
  const [long, setLong] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const teacher = teachers.find((t) => t.id === who);
  const room = !half && long && teacher ? actingClass(teacher.classes, { from, to }, today) : undefined;
  return (
    <>
      <Field label="Teacher" required>
        <Select name="staffId" value={who} onChange={(e) => setWho(e.target.value)} required>
          <option value="" disabled>
            Choose a teacher
          </option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="sr-only">Full days or half a day</legend>
        <Radio label="Full days" name="length" value="days" checked={!half} onChange={() => setHalf(false)} />
        <Radio label="Half day" name="length" value="half" checked={half} onChange={() => setHalf(true)} />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={half ? "Date" : "From"} required>
          <DateField
            name="from"
            value={from}
            onChange={(e) => {
              const day = e.target.value;
              setFrom(day);
              if (to < day) setTo(day);
            }}
            required
          />
        </Field>
        {!half && (
          <Field label="To" required>
            <DateField name="to" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
          </Field>
        )}
      </div>
      {!half && <Checkbox name="long" label="Long leave" checked={long} onChange={(e) => setLong(e.target.checked)} />}
      {room && (
        <Field
          key={who}
          label={`Acting class teacher of ${room.label}`}
          required
          hint="Asked only for a long leave of a class teacher. Any teacher on the list, also one with a class."
        >
          <Select name="acting" defaultValue="" required>
            <option value="" disabled>
              Choose a teacher
            </option>
            {teachers
              .filter((t) => t.id !== who)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </Select>
        </Field>
      )}
    </>
  );
}
