import { Page } from "@/components/ui/page";
import Link from "next/link";
import type { ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApproveAction } from "@/components/ApproveAction";
import { SiblingEmailNote } from "@/components/SiblingCheck";
import { AddFeeFields, FeeLineRow } from "@/components/FeeLineFields";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { buttonVariants } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { Alert } from "@/components/ui/alert";
import { Tag } from "@/components/ui/tag";
import { DescriptionList } from "@/components/ui/description-list";
import { Hint } from "@/components/ui/help";
import { Section } from "@/components/ui/section";
import { Table } from "@/components/ui/table";
import { approveAction, saveDiscountAction, saveFeesAction } from "@/lib/actions/review";
import { unlockAction } from "@/lib/actions/unlock";
import { sameChild } from "@/lib/applications/admission-no";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { authorize } from "@/lib/authz";
import { feesEnrolmentId } from "@/lib/db/collection";
import { getFeeView } from "@/lib/db/fee-plan";
import { numberOwner } from "@/lib/db/review";
import { SIBLING_DISCOUNT } from "@/lib/fees";
import { chargedLabel } from "@/lib/fees/terms";
import { Checkbox } from "@/components/ui/checkbox";
import { formatAdmissionType, formatDiscount, formatGrade, formatMoney } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";
import { ReviewHeader } from "../header";
import { ConfirmOnFees } from "../confirm";
import { loadReview } from "../load";
import { ScrollBox } from "@/components/ui/scroll-box";

const note = "text-xs text-muted-foreground";
const off = (d: { percent: number; flatAmount: number }) => formatDiscount(d.percent, d.flatAmount);

/** Screen 6: the student's own fee list, discounts, tuition worked out, the yearly table, and Approve. */
export default async function FeesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, review: r } = await loadReview(id);
  const v = await getFeeView(r);
  const res = v.result;
  const open = OPEN_STATUSES.includes(r.status);
  const scope = { institutionId: r.institutionId };
  // coordinators cannot change fees or discounts (requirements §5); a rejected form's fees never change
  const decided = r.status === "rejected" || r.status === "approved"; // approved: kept in Fee collection (M13 decision 9)
  const feesClosed = decided || !authorize(user, "feePlan.unlock", scope).ok;
  const discountClosed = decided || !authorize(user, "discount.unlock", scope).ok;
  const enrolmentId = r.status === "approved" ? await feesEnrolmentId(user, r.id) : null;
  const needsConfirm = open && (!r.admissionNo || !r.admissionDate) && authorize(user, "application.review", scope).ok;
  const canApprove = open && authorize(user, "application.approve", scope).ok;
  const first = r.studentName.trim().split(/\s+/)[0];
  const version = <input type="hidden" name="version" value={v.plan?.version ?? 0} />;
  // a re-registration whose number is on a student who does not look like this child is linked only after a tick
  const owner =
    canApprove && r.admissionType === "re_registration" && r.admissionNo ? await numberOwner(r.admissionNo) : null;
  const askLink = owner !== null && !r.studentId && !sameChild(owner, { fullName: r.studentName, dob: r.dob });
  const officer = v.discounts.find((d) => d.kind === "officer");
  const sibling =
    r.siblingVerdict === "verified"
      ? `Verified, ${SIBLING_DISCOUNT.percent}%`
      : r.siblingVerdict === "not_eligible"
        ? "Not eligible"
        : r.siblingClaimed
          ? "Claimed, to verify"
          : "No claim";

  // no "← Details" link: the Details tab beside it is the way back; the empty fragment still replaces the default buttons
  const actions = <></>;

  if (!res)
    return (
      <Page template="record" className="grid gap-4">
        <ReviewHeader review={r} actions={actions} />
        <Alert tone="warning">
          <p role="status">
            There are no fees for {formatGrade(r.gradeName)} at {r.institutionName} this year yet. Set them up in
            Masters, then Fees.
          </p>
        </Alert>
        {needsConfirm && <ConfirmOnFees review={r} />}
      </Page>
    );

  const t = res.tuition;
  const percents = v.discounts.filter((d) => d.percent > 0);
  const monthly = res.lines.filter((l) => l.basis === "monthly");
  const noTransportRate = r.transportOptIn && !v.plan?.frozenAt && !v.live?.transport;
  // the server refuses Approve until the admission number and date are confirmed (approveApplication, "not_confirmed")
  const unconfirmed = !r.admissionNo || !r.admissionDate;
  const discountHint = (
    <Hint label="discounts">
      Tuition only. Percents add up; a flat amount then comes off tuition, split 30/40/30. Every discount given prints
      on the letter under its name; one left at 0% and AED 0 prints nothing.
    </Hint>
  );
  const changeSibling = (
    <>
      {sibling}{" "}
      <Link href={`/applications/${r.id}`} className="text-sm font-normal text-primary underline underline-offset-4">
        Change on Details
      </Link>
    </>
  );
  type Line = (typeof res.lines)[number];
  // the note under the label keeps the narrow Summary column to one line per figure
  const when = (w: string, months: number | null) => {
    const sub = w.startsWith("Term") ? `${months} months` : w === "On admission" ? "one-time fees" : null;
    return (
      <span className="grid whitespace-nowrap">
        {w}
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </span>
    );
  };

  return (
    <Page template="record" className="grid gap-4">
      <ReviewHeader review={r} actions={actions} />
      {(res.warnings.length > 0 || noTransportRate) && (
        <Alert tone="warning">
          <ul role="status">
            {res.warnings.includes("percent_over_100") && (
              <li>The discounts add up to more than 100%: tuition is 0.</li>
            )}
            {res.warnings.includes("discount_exceeds_tuition") && (
              <li>The discounts come to more than the tuition: tuition is 0.</li>
            )}
            {noTransportRate && (
              <li>
                {r.institutionName} has no transport rate for {r.areaName} this year, so there is no transport line.
              </li>
            )}
          </ul>
        </Alert>
      )}
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="grid content-start gap-5 lg:col-span-3">
          <LockSection
            title="Discounts"
            closed={discountClosed}
            onUnlock={unlockAction.bind(null, "application", "discount", r.id)}
            onSave={saveDiscountAction.bind(null, r.id)}
            view={
              <div data-testid="discounts" className="flex items-start justify-between gap-4">
                <DescriptionList
                  columns={3}
                  items={[
                    { label: "Sibling", value: sibling },
                    { label: "Officer discount", value: officer?.name },
                    { label: "Amount", value: officer ? off(officer) : null },
                  ]}
                />
                {discountHint}
              </div>
            }
            fields={
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {version}
                <div className="flex items-start justify-between gap-4 sm:col-span-3">
                  <DescriptionList items={[{ label: "Sibling", value: changeSibling }]} />
                  {discountHint}
                </div>
                <Field label="Officer discount">
                  <Input name="name" defaultValue={officer?.name ?? ""} maxLength={60} />
                </Field>
                <Field label="Percent">
                  <Input name="percent" defaultValue={officer?.percent ?? 0} inputMode="numeric" />
                </Field>
                <Field label="Flat amount (AED)">
                  <Input name="flat" defaultValue={officer?.flatAmount ?? 0} inputMode="numeric" />
                </Field>
              </div>
            }
          />

          <LockSection
            title="Fee lines"
            closed={feesClosed}
            onUnlock={unlockAction.bind(null, "application", "fees", r.id)}
            onSave={saveFeesAction.bind(null, r.id)}
            view={
              <ScrollBox className="overflow-x-auto" data-testid="fee-lines">
                <Table<Line>
                  label="Fee lines"
                  rows={res.lines}
                  rowId={(l) => l.key}
                  empty={null}
                  columns={[
                    {
                      key: "particular",
                      header: "Particular",
                      hint: (
                        <Hint label="the fee list">
                          This list is {first}&apos;s own copy, made from the fee structure; changing it changes {first}{" "}
                          only. Lines nobody changed follow the fee structure until approval. After approval the list is
                          kept in Fee collection.
                        </Hint>
                      ),
                      cell: (l) => (
                        <span className="inline-flex items-center gap-2">
                          {l.label}
                          {l.kind === "transport" && <span className={note}>{l.area}</span>}
                          {l.added && <Tag>Added</Tag>}
                        </span>
                      ),
                    },
                    {
                      key: "charged",
                      header: "Charged",
                      phone: "line",
                      cell: (l) => <span className={note}>{chargedLabel(l, v.year)}</span>,
                    },
                    {
                      key: "amount",
                      header: "Amount",
                      phone: "end",
                      type: "money",
                      hint: <Hint label="the amount">Tuition is the annual figure, before discounts.</Hint>,
                      cell: (l) =>
                        l.standardAmount !== null && l.amount !== l.standardAmount ? (
                          <span className="inline-flex items-baseline gap-2">
                            <span className="sr-only">standard </span>
                            <s className="text-muted-foreground">
                              <Money value={l.standardAmount} bare />
                            </s>
                            <Money value={l.amount} bare />
                          </span>
                        ) : (
                          <Money value={l.amount} bare />
                        ),
                    },
                    {
                      key: "letter",
                      header: "Letter prints (AED)",
                      type: "numeric",
                      cell: (l) =>
                        l.kind === "tuition" ? (
                          <>
                            <ul className="grid justify-items-end gap-1">
                              {t.terms.map((n, i) => (
                                <li key={i} className="flex items-baseline gap-2">
                                  <span className={note}>Term {i + 1}</span>
                                  <Money value={n} bare />
                                </li>
                              ))}
                            </ul>
                            <b>
                              <Money value={t.net} bare />
                            </b>
                          </>
                        ) : l.basis === "monthly" ? (
                          <>
                            <Money value={l.annual} bare /> / year
                          </>
                        ) : (
                          <Money value={l.amount} bare />
                        ),
                    },
                  ]}
                  totals={{
                    particular: "Total fee",
                    letter: (
                      <span data-testid="total-fee">
                        <Money value={res.totals.year} bare />
                      </span>
                    ),
                  }}
                />
              </ScrollBox>
            }
            fields={
              <>
                {version}
                <ul className="grid gap-3">
                  {v.lines.map((l) => (
                    <FeeLineRow
                      key={l.key}
                      lineKey={l.key}
                      label={l.label}
                      basis={chargedLabel(l, v.year)}
                      amount={l.amount}
                      removed={l.removed}
                      tuition={l.kind === "tuition"}
                    />
                  ))}
                </ul>
                <AddFeeFields year={v.year} options={v.addable} />
              </>
            }
          />

          <div data-testid="tuition">
            <Section title="Tuition worked out">
              <Table<{ key: string; label: ReactNode; amount: number; minus: boolean }>
                label="Tuition worked out"
                rowId={(x) => x.key}
                empty={null}
                rows={[
                  {
                    key: "annual",
                    label: (
                      <>
                        Tuition in the list above{" "}
                        <span className={note}>
                          ({formatGrade(r.gradeName)} {formatAdmissionType(r.admissionType).toLowerCase()} rate)
                        </span>
                      </>
                    ),
                    amount: t.annual,
                    minus: false,
                  },
                  ...(t.percentAmount > 0
                    ? [
                        {
                          key: "percent",
                          label:
                            percents.map((d) => `${d.name} ${d.percent}%`).join(" + ") +
                            (percents.length > 1 ? ` = ${t.totalPercent}%` : ""),
                          amount: t.percentAmount,
                          minus: true,
                        },
                      ]
                    : []),
                  ...v.discounts
                    .filter((d) => d.flatAmount > 0)
                    .map((d) => ({
                      key: `flat.${d.id}`,
                      label: `Flat discount, ${d.name}`,
                      amount: d.flatAmount,
                      minus: true,
                    })),
                ]}
                columns={[
                  { key: "label", header: "Step", cell: (x) => x.label },
                  {
                    key: "amount",
                    header: "Amount",
                    type: "numeric",
                    cell: (x) => (
                      <>
                        {x.minus && "−"}
                        <Money value={x.amount} />
                      </>
                    ),
                  },
                ]}
                totals={{ label: "Tuition fee", amount: <Money value={t.net} /> }}
              />
              <p className="mt-3 flex items-center gap-2 text-sm">
                <span className={note}>Three terms</span>
                <span className="tabular-nums">{t.terms.map((n) => formatMoney(n)).join(", ")}</span>
                <Hint label="the terms">
                  Split 30% / 40% / 30%, whole dirhams. Term 3 takes any remainder so the terms add up.
                </Hint>
              </p>
            </Section>
          </div>
        </div>

        <div className="grid content-start gap-5 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-var(--inset-top)-2rem)] lg:overflow-y-auto lg:col-span-2">
          {needsConfirm && <ConfirmOnFees review={r} />}
          <Section title="Summary">
            <div className="grid gap-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-muted-foreground">Total fee</span>
                <span className="text-xl font-semibold">
                  <Money value={res.totals.year} />
                </span>
              </div>
              {/* the 320 px column: tight cells and a header that wraps, so no figure or header is cut */}
              <ScrollBox
                data-testid="yearly"
                className="overflow-x-auto [&_td]:px-2 [&_th]:h-auto [&_th]:whitespace-normal [&_th]:px-2 [&_th]:py-1 [&_th]:align-bottom"
              >
                <Table<(typeof res.yearly)[number]>
                  label="Yearly fee details"
                  rowId={(y) => y.when}
                  empty={null}
                  rows={res.yearly}
                  columns={[
                    { key: "when", header: "When", cell: (y) => when(y.when, y.months) },
                    { key: "tuition", header: "Tuition", phone: "tile", type: "money", cell: (y) => y.tuition },
                    {
                      key: "monthly",
                      header: "Monthly fees",
                      phone: "tile",
                      type: "money",
                      hint:
                        monthly.length > 0 ? (
                          <Hint label="monthly fees">
                            Monthly fees = {monthly.map((l) => `${l.label} ${formatMoney(l.amount)}`).join(" + ")}, per
                            month.
                          </Hint>
                        ) : undefined,
                      cell: (y) => y.monthly,
                    },
                    { key: "total", header: "Total", phone: "tile", type: "money", cell: (y) => y.total },
                  ]}
                />
              </ScrollBox>
              {canApprove && res && (
                <ApproveAction
                  action={approveAction.bind(null, r.id)}
                  blocked={unconfirmed ? "Confirm the admission number and date above to approve." : null}
                  total={formatMoney(res.totals.year)}
                >
                  {/* what this page shows: approval refuses fees that changed since */}
                  {version}
                  <input type="hidden" name="fees" value={feeFingerprint(res)} />
                  {r.siblingEmail && <SiblingEmailNote />}
                  {askLink && (
                    <Alert tone="warning">
                      <Checkbox
                        name="confirmLink"
                        label={`Same child as ${owner.fullName} (the name or date of birth differs)`}
                      />
                    </Alert>
                  )}
                </ApproveAction>
              )}
              {!open && r.status === "approved" && (
                <Alert tone="success">
                  This student is approved. Fees and discounts are kept in Fee collection.
                  {enrolmentId && (
                    <>
                      {" "}
                      <Link
                        prefetch={false}
                        href={`/fee-collection/${enrolmentId}`}
                        className={buttonVariants({ variant: "link" })}
                      >
                        Fee account
                        <LinkPending />
                      </Link>
                    </>
                  )}
                </Alert>
              )}
            </div>
          </Section>
        </div>
      </div>
    </Page>
  );
}
