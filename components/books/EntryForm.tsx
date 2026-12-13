"use client";

import { Fragment, useState, type ChangeEvent, type ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { DocumentUpload } from "@/components/DocumentUpload";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Select } from "@/components/ui/select";
import { addEntryAction } from "@/lib/actions/books";
import { canBe, categoriesOf, FORMS, formLines, needsNote, openOf, sides, TO_CHECK, whoOf, type Answers, type Ask, type Choices, type FormKind } from "@/lib/books/forms"; // prettier-ignore
import { filsFrom, vatOf } from "@/lib/books/money";
import { billTotals } from "@/lib/books/rules";
import { formatFils } from "@/lib/format";

/** A figure Raiz works out, shown in a field's place. */
function Worked({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1 text-sm">
      <span className="font-semibold">{label}</span>
      <output className="flex min-h-9 items-center">{children}</output>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** One side of the entry, as it will be saved. */
function Side({ title, rows }: { title: string; rows: { name: string; fils: number }[] }) {
  return (
    <div className="grid content-start gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length ? (
        <ul className="grid gap-1">
          {rows.map((r) => (
            <li key={r.name} className="flex justify-between gap-4 text-sm">
              <span className="min-w-0 break-words">{r.name}</span>
              <Money value={r.fils} bare fils />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>Shown once the form is filled in.</EmptyState>
      )}
    </div>
  );
}

/**
 * One Add form (A2). Everything typed is held in state, so a refused save keeps it; the two sides under it are the
 * lines the server will post, from the same `formLines`.
 */
export function EntryForm({
  kind,
  institutionId,
  today,
  choices,
}: {
  kind: FormKind;
  institutionId: string;
  today: string;
  choices: Choices;
}) {
  const form = FORMS[kind];
  const [v, setV] = useState<Record<string, string>>({ date: today });
  const [ticks, setTicks] = useState<string[]>([]);
  const [hasVat, setHasVat] = useState(false);
  const [round, setRound] = useState(0); // a new round empties the photo box too
  const clear = () => {
    setV({ date: today });
    setTicks([]);
    setHasVat(false);
    setRound((n) => n + 1);
  };
  /** Takes what is typed under the control's name; `drop` forgets figures that followed the old value. */
  const take = (drop?: string) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setV((old) => ({ ...old, ...(drop && { [drop]: "" }), [name]: value }));
  };
  const typed = (name: string) => filsFrom(v[name] ?? "") ?? 0;

  // the VAT and the amount that pays everything off are offered, and stay correctable
  const beforeVat = typed("beforeVat");
  const vat = v.vat || (hasVat && beforeVat ? formatFils(vatOf(beforeVat)) : "");
  const bill = {
    beforeVat,
    vat: hasVat ? (filsFrom(vat) ?? 0) : 0,
    deduction: typed("deduction"),
    extra: typed("extra"),
  };
  const chosen: Answers = { ...v, items: ticks, bill: beforeVat ? bill : undefined };
  const owed = Math.abs(openOf(kind, chosen, choices).reduce((sum, o) => sum + o.fils, 0));
  const amount = v.amount || (form.pays && owed ? formatFils(owed) : "");
  const answers: Answers = { ...chosen, fils: filsFrom(amount) ?? undefined };
  const lines = formLines(kind, answers, choices);
  const shown = lines && sides(lines, choices, whoOf(kind, answers, choices));
  const paysOff = form.pays || (kind === "transfer" && v.to && v.to === choices.other?.id);
  const tooMuch = paysOff && (answers.fils ?? 0) > owed ? `Not more than ${formatFils(owed)}.` : undefined;

  const parties = form.pays
    ? [...new Map(choices.open.flatMap((o) => (o.key === form.pays!.key && o.partyId ? [[o.partyId, o.who]] : [])))]
    : [];
  if (form.pays && !parties.length) return <EmptyState>{form.pays.none}</EmptyState>;
  if (kind === "paid_for_other" && !choices.other)
    return <EmptyState>The other institution has not started Accounts yet.</EmptyState>;

  const select = (name: Ask, label: string, options: { value: string; label: string }[], drop?: string) => (
    <Field label={label} required>
      <Select name={name} value={v[name] ?? ""} onChange={take(drop)} required>
        <option value="">Choose</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );
  const text = (name: string, label: string, optional?: boolean, max = 160) => (
    <Field label={label} required={!optional}>
      <Input
        name={name}
        value={v[name] ?? ""}
        onChange={take()}
        required={!optional}
        maxLength={max}
        autoComplete="off"
      />
    </Field>
  );
  const sum = (
    name: string,
    label: string,
    value: string,
    props: { error?: string; drop?: string; optional?: boolean } = {},
  ) => (
    <Field label={`${label} (AED)`} required={!props.optional} error={props.error}>
      <Input
        name={name}
        value={value}
        onChange={take(props.drop)}
        required={!props.optional}
        inputMode="decimal"
        autoComplete="off"
        className="tabular-nums"
      />
    </Field>
  );
  const moneyOptions = (side: "from" | "into") =>
    choices.money
      .filter((o) => canBe(side, o))
      .map((o) => ({
        ...o,
        label: o.left === undefined ? o.label : `${o.label} (${formatFils(Math.abs(o.left))} left)`,
      }));

  const draw = ({ ask, label, optional }: (typeof form.fields)[number]): ReactNode => {
    switch (ask) {
      case "date":
        return (
          <Field label={label} required>
            <DateField name="date" value={v.date ?? ""} onChange={take()} max={today} required />
          </Field>
        );
      case "category":
        return select(ask, label, categoriesOf(kind, choices));
      case "dueOn":
        return (
          <Field label={label}>
            <DateField name="dueOn" value={v.dueOn ?? ""} onChange={take()} />
          </Field>
        );
      case "person":
        return select(
          ask,
          label,
          choices.people.map((p) => ({ value: p.value, label: `${p.name} (${p.kind})` })),
        );
      case "money":
        return select(ask, label, moneyOptions(form.group === "in" ? "into" : "from"));
      case "to":
        return select(ask, label, [
          ...moneyOptions("into").filter((o) => o.value !== v.money),
          ...(choices.other ? [{ value: choices.other.id, label: choices.other.name }] : []),
          { value: TO_CHECK, label: choices.names.to_check ?? "To check" },
        ]);
      case "party": {
        const pays = form.pays!;
        const theirs = choices.open.filter((o) => o.key === pays.key && o.partyId === v.party);
        return (
          <>
            <Field label={label} required>
              <Select
                name="party"
                value={v.party ?? ""}
                required
                onChange={(e) => {
                  take("amount")(e);
                  const own = choices.open.filter((o) => o.key === pays.key && o.partyId === e.target.value);
                  setTicks(own.length === 1 ? [own[0]!.item] : []);
                }}
              >
                <option value="">Choose</option>
                {parties.map(([id, who]) => (
                  <option key={id} value={id!}>
                    {who}
                  </option>
                ))}
              </Select>
            </Field>
            {pays.ticks ? (
              theirs.length > 0 && (
                <fieldset className="grid content-start gap-1 text-sm">
                  <legend className="mb-1 font-semibold">{pays.total}</legend>
                  {theirs.map((o) => (
                    <Checkbox
                      key={o.item}
                      name={`item.${o.item}`}
                      checked={ticks.includes(o.item)}
                      onChange={(e) => {
                        setTicks((t) => (e.target.checked ? [...t, o.item] : t.filter((x) => x !== o.item)));
                        setV((old) => ({ ...old, amount: "" }));
                      }}
                      label={
                        <>
                          {o.what}
                          {o.dueOn && (
                            <>
                              , due <DateText value={o.dueOn} />
                            </>
                          )}
                          , <Money value={Math.abs(o.fils)} fils />
                        </>
                      }
                    />
                  ))}
                </fieldset>
              )
            ) : (
              <Worked label={pays.total}>{v.party ? <Money value={owed} fils /> : "Choose who first"}</Worked>
            )}
          </>
        );
      }
      case "other":
        return <Worked label={label}>{choices.other!.name}</Worked>;
      case "amount":
        return sum("amount", label, amount, { error: tooMuch });
      case "figures":
        return (
          <>
            {sum("beforeVat", label, v.beforeVat ?? "", { drop: "vat" })}
            <div className="grid content-start gap-1 text-sm">
              <Checkbox
                label="VAT applicable, 5%"
                checked={hasVat}
                onChange={(e) => {
                  setHasVat(e.target.checked);
                  setV((old) => ({ ...old, vat: "" }));
                }}
              />
              {hasVat && (
                <Input
                  name="vat"
                  value={vat}
                  onChange={take()}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="VAT (AED), can be corrected"
                  className="tabular-nums"
                />
              )}
            </div>
            <Worked
              label={kind === "income_later" ? "Total to collect" : form.group === "in" ? "Total received" : "Total"}
            >
              <Money value={beforeVat + bill.vat} fils />
            </Worked>
          </>
        );
      case "extras":
        return (
          <>
            {sum("deduction", "Deduction", v.deduction ?? "", { optional: true })}
            {text("deductionReason", "Why part of the bill is not paid", !bill.deduction)}
            {sum("extra", "Extra charges", v.extra ?? "", { optional: true })}
            {text("extraReason", "What they are for", !bill.extra)}
            <Worked label="Net expense">
              <Money value={billTotals(bill).net} fils />
            </Worked>
          </>
        );
      case "photo":
        return <DocumentUpload docKey="bill" label={label} />;
      case "who":
        return (
          <Field label={label} required={!optional}>
            <Input
              name="who"
              value={v.who ?? ""}
              onChange={take()}
              list="known-names"
              required
              maxLength={120}
              autoComplete="off"
            />
          </Field>
        );
      case "note":
        return text("note", label, optional && !needsNote(kind, chosen, choices), 300);
      case "reference":
        return text(ask, label, optional, 60);
      case "what":
      case "purchasedFrom":
        return text(ask, label, optional, ask === "what" ? 160 : 120);
    }
  };

  return (
    <ActionForm
      action={async (prev, data) => {
        const r = await addEntryAction(institutionId, prev, data);
        if (r.ok) clear();
        return r;
      }}
      keeps
      submit="Save"
      primary
      after={
        <Button type="button" variant="secondary" onClick={clear}>
          Cancel
        </Button>
      }
    >
      <input type="hidden" name="form" value={kind} />
      <datalist id="known-names">
        {choices.known.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div key={round} className="grid w-full gap-x-6 gap-y-4 sm:grid-cols-2">
        {form.fields.map((f) => (
          <Fragment key={f.ask}>{draw(f)}</Fragment>
        ))}
      </div>
      {form.note && <p className="w-full text-sm text-muted-foreground">{form.note}</p>}
      <div
        role="group"
        aria-label="What will be saved"
        className="grid w-full gap-6 rounded-lg bg-muted p-4 sm:grid-cols-2"
        data-testid="sides"
      >
        <Side title="Where it went" rows={shown?.to ?? []} />
        <Side title="Where it came from" rows={shown?.from ?? []} />
      </div>
    </ActionForm>
  );
}
