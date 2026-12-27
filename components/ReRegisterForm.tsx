"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { takeSaidSo } from "@/components/AnswerForParent";
import { DocumentUpload } from "@/components/DocumentUpload";
import { localPhone, PhoneInput } from "@/components/PhoneInput";
import { MapView } from "@/components/transport/Map";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dialogSurface } from "@/components/ui/confirm-dialog";
import { DateField } from "@/components/ui/date-field";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { FileInput } from "@/components/ui/file-input";
import { Input, inputVariants, Textarea } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Radio } from "@/components/ui/radio";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/actions/auth";
import type { AnswerPage } from "@/lib/db/reregistration";
import { firstName } from "@/lib/families/labels";
import { formatDate, formatMoney, formatMonthName, formatPhone, formatYear } from "@/lib/format";
import { shrinkChosen } from "@/lib/uploads/shrink";
import { phoneDigits } from "@/lib/validators/application";
import { HEALTH_MAX } from "@/lib/validators/students";

export type ReRegisterPage = Omit<AnswerPage, "familyId" | "askedBy">;
type Win = "contacts" | "home" | "health" | "id";
type Pin = { lat: number; lng: number } | null;

const PHONES = ["fatherMobile", "fatherWhatsapp", "motherMobile", "motherWhatsapp"] as const;
const PARENTS = ["father", "mother"] as const;
// the parent's 44 px; inside the staff frame its own 36 px, as the admission form does
const big = "md:in-data-[density=dense]:min-h-9 md:in-data-[density=dense]:text-sm";
const fileBox = "w-full min-w-0 file:min-h-11";

/** The page's values as its controls hold them: text, a phone without its code, transport as "yes" or "no". */
function typedValues(v: ReRegisterPage["values"]) {
  const text = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? x : ""])) as Record<
    Exclude<keyof ReRegisterPage["values"], "transportOptIn">,
    string
  >;
  for (const k of PHONES) text[k] = localPhone(text[k]);
  return { ...text, transportOptIn: v.transportOptIn ? "yes" : "no" };
}
type Values = ReturnType<typeof typedValues>;

const phone = (v: string) => (v.trim() ? formatPhone(`+971${phoneDigits(v)}`) : "");

/**
 * A window of the page. It stays inside the form so that its file boxes are sent; anything but Save, Esc too, is Cancel.
 */
function Window({
  title,
  dialog,
  onSave,
  onClose,
  children,
}: {
  title: string;
  dialog: RefObject<HTMLDialogElement | null>;
  onSave: () => void;
  onClose: (saved: boolean) => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={(e) => onClose(e.currentTarget.returnValue === "save")}
      onKeyDown={(e) => {
        // Enter in a box keeps the window's answers; it must not send the page
        if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "file") {
          e.preventDefault();
          onSave();
        }
      }}
      className={`m-auto max-h-[calc(100dvh-var(--inset-top)-2rem)] overflow-y-auto max-md:animate-in max-md:slide-in-from-bottom-8 md:w-[min(28rem,calc(100%-2rem))] ${dialogSurface} backdrop:bg-foreground/40`}
    >
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">{children}</div>
      <div className="mt-6 flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="secondary" size="lg" className={big} onClick={() => dialog.current?.close()}>
          Cancel
        </Button>
        <Button type="button" size="lg" className={big} onClick={onSave}>
          Save
        </Button>
      </div>
    </dialog>
  );
}

/**
 * Y4: next year's answer, already filled in, for the parent and (with `office`) for the office. What a window keeps is
 * posted by hidden inputs; the server reads and checks all of it again (`reRegisterInput`).
 */
export function ReRegisterForm({
  page,
  action,
  doneHref,
  office = false,
  to,
}: {
  page: ReRegisterPage;
  action: (prev: ActionResult | undefined, form: FormData) => Promise<ActionResult>;
  doneHref: string;
  office?: boolean;
  /** The grade and year of a child who comes back (Y10), "<grade>.<year>". */
  to?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => typedValues(page.values));
  const [pin, setPin] = useState<Pin>(page.heldPin);
  const [chosen, setChosen] = useState({ photo: "", emiratesId: "" });
  const [upload, setUpload] = useState({ round: 0, tokens: "" });
  const [open, setOpen] = useState<Win | null>(null);
  const [sent, setSent] = useState(0);
  const who = useRef<HTMLInputElement>(null);
  // typed in Y5's window; a page opened any other way starts with an empty box
  useEffect(() => {
    const typed = office && takeSaidSo(page.enrolmentId);
    if (typed) who.current!.value = typed;
  }, [office, page.enrolmentId]);

  const [state, run, pending] = useActionState(async (prev: ActionResult | undefined, form: FormData) => {
    const result = await action(prev, form);
    if (result.ok) {
      toast(result.message ?? "Done.");

      // the files are stored now: the boxes start empty again
      setSent((n) => n + 1);
      setChosen({ photo: "", emiratesId: "" });
      setUpload({ round: 0, tokens: "" });
      router.push(doneHref);
    }
    return result;
  }, undefined);
  const refusal = state && !state.ok ? state.error : null;
  const err = refusal?.fields ?? {};
  const alertBox = useRef<HTMLDivElement>(null);
  useEffect(() => alertBox.current?.focus(), [state]);

  const contacts = useRef<HTMLDialogElement>(null);
  const home = useRef<HTMLDialogElement>(null);
  const health = useRef<HTMLDialogElement>(null);
  const id = useRef<HTMLDialogElement>(null);
  const dialogs = { contacts, home, health, id };
  const photo = useRef<HTMLInputElement>(null);
  const before = useRef<{ values: Values; pin: Pin; photo: FileList | null; tokens: string }>(null);
  const tokens = () => id.current?.querySelector<HTMLInputElement>('input[name="doc.emiratesId"]');

  function change(win: Win) {
    const dialog = dialogs[win].current!;
    before.current = { values, pin, photo: photo.current?.files ?? null, tokens: tokens()?.value ?? "" };
    dialog.returnValue = "";
    dialog.showModal();
    setOpen(win);
  }
  function save(win: Win) {
    const dialog = dialogs[win].current!;
    const boxes = dialog.querySelectorAll<HTMLInputElement>("input, select, textarea");
    if ([...boxes].every((b) => b.reportValidity())) dialog.close("save");
  }
  function closed(win: Win, saved: boolean) {
    setOpen(null);
    const was = before.current!;
    if (!saved) {
      setValues(was.values);
      setPin(was.pin);
    }
    if (win !== "id") return;
    if (saved) {
      setChosen({ photo: photo.current?.files?.[0]?.name ?? "", emiratesId: tokens()?.dataset.shown ?? "" });
      setUpload((u) => ({ ...u, tokens: tokens()?.value ?? "" }));
    } else {
      if (was.photo?.length) photo.current!.files = was.photo;
      else photo.current!.value = "";
      setUpload((u) => ({ round: u.round + 1, tokens: was.tokens }));
    }
  }

  const set = (name: keyof Values) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [name]: e.target.value }));
  const bind = (name: keyof Values) => ({ value: values[name], onChange: set(name) });

  const riding = values.transportOptIn === "yes";
  const area = page.areas.find((a) => a.id === values.areaId);
  const at = pin ?? page.pin;
  const fees = page.fees && ((riding && page.fees.byArea[values.areaId]) || page.fees.none);
  const validTo = values.emiratesIdValidTo;

  const errors = (...names: string[]) =>
    names.map(
      (n) =>
        err[n] && (
          <p key={n} className="mt-2 text-sm text-destructive">
            {err[n]}
          </p>
        ),
    );
  const changeButton = (win: Win, what: string) => (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      className={big}
      aria-label={`Change ${what}`}
      onClick={() => change(win)}
    >
      Change
    </Button>
  );
  const windowOf = (win: Win, title: string, children: ReactNode) => (
    <Window
      title={`Change: ${title}`}
      dialog={dialogs[win]}
      onSave={() => save(win)}
      onClose={(saved) => closed(win, saved)}
    >
      {children}
    </Window>
  );

  return (
    <form
      key={sent}
      // never a GET with a child's answers in the address, should the button be pressed before the page is ready
      method="post"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const form = new FormData(e.currentTarget);
        startTransition(() => run(form));
      }}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6"
    >
      {refusal && (
        <Alert ref={alertBox} tone="danger" refusal testId="form-error">
          {refusal.message}
        </Alert>
      )}

      {Object.entries(values).map(([name, value]) =>
        name === "emiratesId" && page.hasEmiratesId ? null : (
          <input key={name} type="hidden" name={name} value={value} />
        ),
      )}
      <input type="hidden" name="version" value={page.version} />
      {to && <input type="hidden" name="to" value={to} />}
      <input type="hidden" name="pinLat" value={pin?.lat ?? ""} />
      <input type="hidden" name="pinLng" value={pin?.lng ?? ""} />

      <Section title="Contacts" actions={changeButton("contacts", "Contacts")}>
        <DescriptionList
          inline
          items={[
            ...PARENTS.map((p) => ({
              label: p === "father" ? "Father" : "Mother",
              value: [page[p], phone(values[`${p}Mobile`])].filter(Boolean).join(", "),
            })),
            { label: "Email", value: values.email },
          ]}
        />
        {errors("email", ...PARENTS.flatMap((p) => [`${p}Mobile`, `${p}Whatsapp`, `${p}Email`]))}
      </Section>
      <Section title="Home" actions={changeButton("home", "Home")}>
        <DescriptionList
          inline
          items={[
            { label: "Area", value: area?.name },
            { label: "Address", value: values.villaDetails },
          ]}
        />
        {errors("areaId", "villaDetails")}
      </Section>
      <Section title="Transport" actions={changeButton("home", "Transport")}>
        <DescriptionList
          inline
          items={[
            {
              label: "Next year",
              value: !riding ? "No" : area?.monthly != null ? `Yes, ${formatMoney(area.monthly)} a month` : "Yes",
            },
            ...(riding ? [{ label: "Pick-up and drop point", value: values.pickupPoint || values.villaDetails }] : []),
          ]}
        />
        {errors("transportOptIn", "pickupPoint", "pinLat", "pinLng")}
      </Section>
      <Section title="Health" actions={changeButton("health", "Health")}>
        <DescriptionList
          inline
          items={[
            { label: "Conditions", value: values.healthConditions },
            { label: "Allergies", value: values.healthAllergies },
            { label: "Medication", value: values.healthMedication },
          ]}
        />
        {errors("healthConditions", "healthAllergies", "healthMedication")}
      </Section>
      <Section title="Emirates ID and photo" actions={changeButton("id", "Emirates ID and photo")}>
        <DescriptionList
          inline
          items={[
            {
              label: "Emirates ID",
              value: (
                <span className="flex flex-wrap items-center gap-x-3">
                  {validTo ? `Ends ${formatDate(validTo)}` : "No date on record"}
                  {validTo && validTo < page.year.endDate && <Badge role="warning">Please add the new one</Badge>}
                  {chosen.emiratesId && <span className="break-all">{chosen.emiratesId}</span>}
                </span>
              ),
            },
            {
              label: "Photo",
              value: chosen.photo || (page.photoAdded ? `Added ${formatDate(page.photoAdded)}` : "None yet"),
            },
          ]}
        />
        {errors("emiratesId", "emiratesIdValidTo", "doc.emiratesId", "photo")}
      </Section>

      {windowOf(
        "contacts",
        "Contacts",
        <>
          {PARENTS.filter((p) => page[p] !== null).map((p) => {
            const whose = p === "father" ? "Father's" : "Mother's";
            return (
              <div key={p} className="grid grid-cols-[minmax(0,1fr)] gap-4">
                {(["Mobile", "Whatsapp"] as const).map((kind) => (
                  <Field
                    key={kind}
                    label={`${whose} ${kind === "Mobile" ? "mobile" : "WhatsApp"}`}
                    htmlFor={`rereg-${p}${kind}`}
                    error={err[`${p}${kind}`]}
                  >
                    <PhoneInput id={`rereg-${p}${kind}`} className={inputVariants()} {...bind(`${p}${kind}`)} />
                  </Field>
                ))}
                <Field label={`${whose} email`} error={err[`${p}Email`]}>
                  <Input type="email" {...bind(`${p}Email`)} />
                </Field>
              </div>
            );
          })}
          <Field label="Email" required error={err.email}>
            <Input type="email" required {...bind("email")} />
          </Field>
        </>,
      )}
      {windowOf(
        "home",
        "Home and Transport",
        <>
          <Field label="Area" required error={err.areaId}>
            <Select required {...bind("areaId")}>
              <option value="">Choose…</option>
              {page.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Address" required error={err.villaDetails}>
            <Input required maxLength={300} {...bind("villaDetails")} />
          </Field>
          <fieldset className="flex flex-wrap gap-x-6 text-sm">
            <legend className="font-semibold">Transport</legend>
            {["yes", "no"].map((o) => (
              <Radio
                key={o}
                // a name of its own groups the two; the server reads the hidden input
                name="transportChoice"
                value={o}
                label={`Transport: ${o}`}
                checked={values.transportOptIn === o}
                onChange={set("transportOptIn")}
                className="min-h-11"
              />
            ))}
          </fieldset>
          {riding && (
            <>
              <Field label="Pick-up and drop point" required error={err.pickupPoint}>
                <Input required maxLength={300} {...bind("pickupPoint")} />
              </Field>
              <p className="text-sm text-muted-foreground">
                Then place the pin on the map. The transport coordinator verifies it.
              </p>
              {open === "home" && (
                <MapView
                  label="Map with the pick-up pin"
                  height={280}
                  named
                  keepView
                  // the pin first: the map opens on it
                  marks={[...(at ? [{ ...at, label: "Pick-up pin" }] : []), ...(page.school ? [page.school] : [])]}
                  onPick={(lat, lng) => setPin({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) })}
                  middle="Place the pin at the centre of the map"
                />
              )}
              <p role="status" className="text-xs text-muted-foreground">
                {pin ? "The pin is placed." : page.pin ? "This is this year's pin." : "No pin yet."}
              </p>
              <p className="text-sm">
                {area?.monthly == null
                  ? "This area has no transport price yet."
                  : page.begun
                    ? `Transport is ${formatMoney(area.monthly)} a month.`
                    : `Transport becomes ${formatMoney(area.monthly)} a month from ${formatMonthName(page.year.startDate)}. This year's bus does not change.`}
              </p>
            </>
          )}
        </>,
      )}
      {windowOf(
        "health",
        "Health",
        <>
          {(
            [
              ["healthConditions", "Conditions"],
              ["healthAllergies", "Allergies"],
              ["healthMedication", "Medication"],
            ] as const
          ).map(([name, label]) => (
            <Field key={name} label={label} error={err[name]}>
              <Textarea rows={2} maxLength={HEALTH_MAX[name]} {...bind(name)} />
            </Field>
          ))}
        </>,
      )}
      {windowOf(
        "id",
        "Emirates ID and photo",
        <>
          {!page.hasEmiratesId && (
            <Field label="Emirates ID number" error={err.emiratesId}>
              <Input inputMode="numeric" placeholder="784-2019-1234567-1" {...bind("emiratesId")} />
            </Field>
          )}
          <Field label="Valid to" required={!!values.emiratesId} error={err.emiratesIdValidTo}>
            <DateField required={!!values.emiratesId} {...bind("emiratesIdValidTo")} />
          </Field>
          <DocumentUpload
            key={upload.round}
            docKey="emiratesId"
            label="Emirates ID"
            tokens={upload.tokens}
            error={err["doc.emiratesId"]}
            fileClassName={fileBox}
          />
          <Field label="Photo" error={err.photo}>
            <FileInput
              ref={photo}
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => shrinkChosen(e.currentTarget, 1600)}
              className={fileBox}
            />
          </Field>
        </>,
      )}

      <Section title={`Fees, ${formatYear(page.year.label)}`}>
        {fees ? (
          <div className="grid gap-2">
            <Table
              label={`Fees, ${formatYear(page.year.label)}`}
              hideHeader
              rows={fees.lines}
              rowId={(l) => l.key}
              columns={[
                { key: "label", header: "Fee", cell: (l) => l.label },
                { key: "amount", header: "Amount", type: "numeric", cell: (l) => <Money value={l.amount} /> },
              ]}
              totals={{ label: "The year", amount: <Money value={fees.year} /> }}
              empty={null}
            />
            <p className="text-sm">
              {fees.terms.map((t, i) => (
                <span key={i}>
                  Term {i + 1}: <Money value={t} bare />.{" "}
                </span>
              ))}
              No registration fee. Nothing is paid now.
            </p>
            {page.sibling !== null && (
              <p className="text-sm">With the sibling discount of {page.sibling}%. The office checks it again.</p>
            )}
          </div>
        ) : (
          <p className="text-sm">The fees of next year are not set yet.</p>
        )}
      </Section>

      <Section title="What a change does, and when">
        <DescriptionList
          inline
          items={[
            { label: "Phone, email, health, photo, Emirates ID", value: "The day the office approves it", long: true },
            {
              label: "Home area, address, transport, pick-up point",
              value: page.begun
                ? "The day after the office approves it"
                : `${formatDate(page.year.startDate)}. Until then this year's bus, fees and OT card stay`,
              long: true,
            },
            ...(page.begun
              ? []
              : [
                  {
                    label: "Moving house before then",
                    value:
                      "Ask for a change on your child's page, as during the year. Next year follows by itself, also when the bus is stopped",
                    long: true,
                  },
                ]),
          ]}
        />
      </Section>

      {office && (
        <Field label="Who said so, and how" required error={err.saidSo}>
          <Input ref={who} name="saidSo" required maxLength={300} />
        </Field>
      )}
      <Button size="lg" pending={pending} className={`w-full sm:w-auto sm:justify-self-start ${big}`}>
        {page.state === "sent" ? "Send the changes" : `Re-register ${firstName(page.name)}`}
      </Button>
    </form>
  );
}
