import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { DialogForm } from "@/components/books/DialogForm";
import { Dialog } from "@/components/Dialog";
import { PinPicker } from "@/components/family/PinPicker";
import { Reload } from "@/components/family/Reload";
import { ChildTabs, REQUEST_OUTCOME } from "@/components/family/parts";
import { LinkPending } from "@/components/LinkPending";
import { LiveRefresh } from "@/components/transport/LiveRefresh";
import { MapView } from "@/components/transport/Map";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Section } from "@/components/ui/section";
import { Select } from "@/components/ui/select";
import { askTransportAction, takeBackTransportAction } from "@/lib/actions/family";
import { requireFamily } from "@/lib/auth/family";
import { today } from "@/lib/db/applications";
import { familyTabs } from "@/lib/db/family/children";
import { askWindow, familyTransport, type AskWindow } from "@/lib/db/family/transport";
import { firstName } from "@/lib/families/labels";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Transport | Raiz" };

const KINDS = { stop: "Stop", skip: "Skip months", start: "Start" } as const;

/** P7: the child's bus, the map during its trips, and one window for every change. */
export default async function TransportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (name: string) => (typeof sp[name] === "string" ? sp[name] : undefined);
  const family = await requireFamily();
  const found = await familyTabs(family, one("child"));
  if (!found) notFound();
  const { card, tabs } = found;
  const title = <h1 className="text-2xl font-semibold text-brand-deep">Transport</h1>;
  if (!card)
    return (
      <>
        {title}
        <EmptyState>None of your children is at school now.</EmptyState>
      </>
    );
  const t = await familyTransport(card);
  const name = firstName(card.name);
  const here = `/family/transport?child=${card.enrolmentId}`;
  const dialog = one("dialog");
  const ask =
    dialog === "ask" && t.canAsk
      ? await askWindow(card, {
          kind: one("kind"),
          months: one("months"),
          month: [sp.month ?? []].flat(),
          areaId: one("areaId"),
        })
      : null;
  const pinning = dialog === "pin" && t.canPin;
  const onlyStart = !t.rides;

  return (
    <>
      {title}
      <ChildTabs page="/family/transport" tabs={tabs} current={card.enrolmentId} />
      {/* not while a window is open: it is being filled in */}
      {t.map && !ask && !pinning && <LiveRefresh />}
      {t.map && (
        <div className="grid gap-2" data-testid="bus-map">
          {t.map.live && (
            <MapView
              // framed anew for another child, and when the bus is first heard from
              key={`${card.enrolmentId} ${!!t.map.live.bus}`}
              label="Map with the bus"
              height={300}
              named
              keepView
              marks={[t.map.live.bus, t.map.live.school].filter((m) => m !== null)}
            />
          )}
          <p className="text-sm">{[t.map.live?.said, t.map.hours].filter(Boolean).join(" ")}</p>
        </div>
      )}
      <Section title={`${name}’s bus`}>
        <div className="grid justify-items-start gap-4">
          <div className="w-full" data-testid="child-bus">
            <DescriptionList
              inline
              items={[
                ...(t.bus
                  ? [
                      { label: "Bus", value: `${t.bus.number}, ${t.bus.plate}` },
                      { label: "Route", value: t.bus.route },
                    ]
                  : [{ label: "Bus", value: t.rides ? "Not assigned yet" : "Not on a bus yet" }]),
                ...(t.rides || t.canPin
                  ? [
                      { label: "Pick-up and drop point", value: t.point },
                      {
                        label: "Pick-up pin",
                        value: (
                          <span className="grid justify-items-start gap-1">
                            {!t.pin
                              ? "Not placed yet"
                              : t.pin.verified
                                ? "On the map, verified by the school"
                                : "On the map, not verified by the school yet"}
                            {t.canPin && (
                              <Link
                                href={`${here}&dialog=pin`}
                                scroll={false}
                                prefetch={false}
                                className={buttonVariants({ variant: "secondary", size: "lg" })}
                              >
                                {t.pin ? "Move the pin" : "Place the pin"}
                                <LinkPending />
                              </Link>
                            )}
                          </span>
                        ),
                      },
                    ]
                  : []),
                ...(t.months ? [{ label: "Months", value: t.months }] : []),
              ]}
            />
          </div>
          {t.canAsk && (
            <Link
              href={`${here}&dialog=ask`}
              scroll={false}
              prefetch={false}
              className={buttonVariants({ variant: "primary", size: "lg" })}
            >
              {onlyStart ? "Start transport" : "Ask for a change"}
              <LinkPending />
            </Link>
          )}
        </div>
      </Section>
      {t.requests.length > 0 && (
        <Section title="What you asked for">
          <ul className="grid divide-y divide-border" data-testid="transport-requests">
            {t.requests.map((r) => {
              const outcome = REQUEST_OUTCOME[r.outcome ?? "waiting"];
              return (
                <li key={r.id} className="grid justify-items-start gap-1 py-3">
                  <strong className="font-semibold">{r.what}</strong>
                  {r.note && <span className="whitespace-pre-line">{r.note}</span>}
                  <span className="text-sm text-muted-foreground">Sent {formatDate(today(r.askedAt))}</span>
                  <Badge role={outcome.role}>{outcome.word}</Badge>
                  {r.reason && <span className="text-sm">{r.reason}</span>}
                  {!r.outcome && (
                    <ActionForm
                      action={takeBackTransportAction.bind(null, card.enrolmentId, r.id)}
                      submit="Take back"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {pinning && (
        <Dialog title={t.pin ? "Move the pin" : "Place the pin"} closeHref={here} closeButton={false}>
          <PinPicker enrolmentId={card.enrolmentId} pin={t.pin} school={t.school} closeHref={here} />
        </Dialog>
      )}
      {dialog === "ask" && !ask && (
        <Dialog title="Ask for a change" closeHref={here}>
          <p className="text-sm">
            {t.waiting ? `A request for ${name} is waiting already.` : `Nothing can be asked for ${name} now.`}
          </p>
        </Dialog>
      )}
      {ask && (
        <Dialog
          title={
            ask.kind === "start" && ask.kinds.length === 1
              ? `Start transport for ${name}`
              : ask.kind === "stop"
                ? `Stop transport for ${name}`
                : "Ask for a change"
          }
          closeHref={here}
          closeButton={false}
        >
          <AskForm key={card.enrolmentId} enrolmentId={card.enrolmentId} tabs={tabs} ask={ask} closeHref={here} />
        </Dialog>
      )}
    </>
  );
}

function AskForm({
  enrolmentId,
  tabs,
  ask,
  closeHref,
}: {
  enrolmentId: string;
  tabs: { enrolmentId: string; name: string }[];
  ask: AskWindow;
  closeHref: string;
}) {
  // P7 draws "Start transport for Zayd" for that child alone: no choice of child or of change
  const onlyStart = ask.kinds.every((k) => k === "start");
  return (
    <DialogForm action={askTransportAction.bind(null, enrolmentId)} submit="Send" closeHref={closeHref}>
      <Reload
        base="/family/transport?dialog=ask"
        names={["child", "kind", "months", "month", "areaId"]}
        sentence={ask.sentence}
      >
        {onlyStart ? (
          <input type="hidden" name="child" value={enrolmentId} />
        ) : (
          <Field label="Child" required>
            <Select name="child" defaultValue={enrolmentId}>
              {tabs.map((t) => (
                <option key={t.enrolmentId} value={t.enrolmentId}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {ask.kinds.length > 1 ? (
          <fieldset className="flex flex-wrap gap-6">
            <legend className="sr-only">Change</legend>
            {ask.kinds.map((k) => (
              <Radio
                key={k}
                label={KINDS[k]}
                name="kind"
                value={k}
                defaultChecked={k === ask.kind}
                className="min-h-11"
              />
            ))}
          </fieldset>
        ) : (
          <input type="hidden" name="kind" value={ask.kind} />
        )}
        {ask.kind === "skip" ? (
          <fieldset className="flex flex-wrap gap-4">
            <legend className="sr-only">Months to skip</legend>
            {ask.chips!.map((m) => (
              <Checkbox
                key={m.bit}
                label={m.name}
                name="month"
                value={m.bit}
                defaultChecked={m.on}
                className="min-h-11"
              />
            ))}
          </fieldset>
        ) : (
          <div key={ask.kind} className="grid gap-4">
            {ask.kind === "start" && (
              <>
                <Field label="Area" required>
                  <Select name="areaId" defaultValue={ask.areaId} required>
                    <option value="">Choose…</option>
                    {ask.areas!.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Pick-up and drop point"
                  required
                  hint="Then place the pin on the map. The transport coordinator verifies it."
                >
                  <Input name="pickupPoint" defaultValue={ask.point ?? ""} maxLength={300} required />
                </Field>
              </>
            )}
            <Field label={ask.kind === "stop" ? "Last month" : "From"} required>
              <Select name="months" defaultValue={ask.months}>
                {ask.options!.map((o) => (
                  <option key={o.months} value={o.months}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
        {ask.kind === "skip" && (
          <Field label="Note">
            <Textarea name="note" rows={2} maxLength={500} />
          </Field>
        )}
      </Reload>
    </DialogForm>
  );
}
