import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Card, cardTable } from "@/components/Card";
import { Field, inputClass } from "@/components/Field";
import { LinkPending } from "@/components/LinkPending";
import { LockSection } from "@/components/LockSection";
import { recordGrid, Val } from "@/components/RecordSections";
import { buttonVariants } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { Alert } from "@/components/ui/alert";
import { Tag } from "@/components/ui/tag";
import { approveAction, saveDiscountAction, saveFeesAction } from "@/lib/actions/review";
import { unlockAction } from "@/lib/actions/unlock";
import { sameChild } from "@/lib/applications/admission-no";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { authorize } from "@/lib/authz";
import { feesEnrolmentId } from "@/lib/db/collection";
import { getFeeView } from "@/lib/db/fee-plan";
import { numberOwner } from "@/lib/db/review";
import { SIBLING_DISCOUNT } from "@/lib/fees";
import { formatAdmissionType, formatDiscount, formatGrade, formatMoney } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";
import { ReviewHeader } from "../header";
import { loadReview } from "../load";

const BASIS = { one_time: "One-time", monthly: "Monthly × 10", termly: "3 terms" } as const;
const note = "block text-xs text-muted-foreground";
const num = "text-right whitespace-nowrap";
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
  const canApprove = open && authorize(user, "application.approve", scope).ok;
  const first = r.studentName.trim().split(/\s+/)[0];
  const version = <input type="hidden" name="version" value={v.plan?.version ?? 0} />;
  // a re-registration whose number is on a student who does not look like this child is linked only after a tick
  const owner =
    canApprove && r.admissionType === "re_registration" && r.admissionNo ? await numberOwner(r.admissionNo) : null;
  const askLink = owner !== null && !sameChild(owner, { fullName: r.studentName, dob: r.dob });
  const officer = v.discounts.find((d) => d.kind === "officer");
  const sibling =
    r.siblingVerdict === "verified"
      ? `Verified · ${SIBLING_DISCOUNT.percent}%`
      : r.siblingVerdict === "not_eligible"
        ? "Not eligible"
        : r.siblingClaimed
          ? "Claimed, to verify"
          : "No claim";

  const actions = (
    <>
      <Link prefetch={false} href={`/applications/${r.id}`} className={buttonVariants({ variant: "outline" })}>
        ← Details
        <LinkPending />
      </Link>
      {canApprove && r.admissionNo && res && (
        <ActionForm action={approveAction.bind(null, r.id)} submit="Approve" primary>
          {/* what this page shows: approval refuses fees that changed since */}
          {version}
          <input type="hidden" name="fees" value={feeFingerprint(res)} />
          {askLink && (
            <Alert tone="warning">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="confirmLink" />
                Same child as {owner.fullName} (the name or date of birth differs)
              </label>
            </Alert>
          )}
        </ActionForm>
      )}
    </>
  );

  if (!res)
    return (
      <div className="grid gap-4">
        <ReviewHeader review={r} actions={actions} />
        <Alert tone="warning">
          <p role="status">
            There are no fees for {formatGrade(r.gradeName)} at {r.institutionName} this year yet. Set them up in
            Masters → Fees.
          </p>
        </Alert>
      </div>
    );

  const t = res.tuition;
  const percents = v.discounts.filter((d) => d.percent > 0);
  const monthly = res.lines.filter((l) => l.basis === "monthly");
  const noTransportRate = r.transportOptIn && !v.plan?.frozenAt && !v.live?.transport;

  return (
    <div className="grid gap-4">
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
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="grid content-start gap-5 lg:col-span-2">
          <LockSection
            title="Discounts"
            closed={discountClosed}
            onUnlock={unlockAction.bind(null, "application", "discount", r.id)}
            onSave={saveDiscountAction.bind(null, r.id)}
            view={
              <>
                <dl className={`${recordGrid} sm:grid-cols-3`} data-testid="discounts">
                  <Val label="Sibling">{sibling}</Val>
                  <Val label="Officer discount">{officer?.name ?? <Empty />}</Val>
                  <Val label="Amount">{officer ? off(officer) : <Empty />}</Val>
                </dl>
                <p className="mt-4 text-xs text-muted-foreground">
                  Tuition only. Percents add up; a flat amount then comes off tuition, split 30/40/30. Every discount
                  given prints on the letter under its name; one left at 0% and AED 0 prints nothing.
                </p>
              </>
            }
            fields={
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {version}
                <dl className={`${recordGrid} sm:col-span-3`}>
                  <Val label="Sibling (follows the verdict on Details)">{sibling}</Val>
                </dl>
                <Field label="Officer discount">
                  <input name="name" defaultValue={officer?.name ?? ""} maxLength={60} className={inputClass} />
                </Field>
                <Field label="Percent">
                  <input
                    name="percent"
                    defaultValue={officer?.percent ?? 0}
                    inputMode="numeric"
                    className={inputClass}
                  />
                </Field>
                <Field label="Flat amount (AED)">
                  <input
                    name="flat"
                    defaultValue={officer?.flatAmount ?? 0}
                    inputMode="numeric"
                    className={inputClass}
                  />
                </Field>
              </div>
            }
          />

          <LockSection
            title={`${first}'s fees`}
            closed={feesClosed}
            onUnlock={unlockAction.bind(null, "application", "fees", r.id)}
            onSave={saveFeesAction.bind(null, r.id)}
            view={
              <div className="overflow-x-auto">
                <table className={cardTable} data-testid="fee-lines">
                  <thead>
                    <tr>
                      <th>Particular</th>
                      <th>Charged</th>
                      <th className="text-right">Amount (AED)</th>
                      <th className="text-right">Letter prints (AED)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.lines.map((l) => (
                      <tr key={l.key} className="border-t align-top">
                        <td>
                          {l.label}
                          {l.kind === "transport" && <span className={note}>{l.area}</span>}
                          {l.kind === "tuition" && <span className={note}>annual, before discounts</span>}
                          {l.added && (
                            <span className="block">
                              <Tag>Added</Tag>
                            </span>
                          )}
                        </td>
                        <td className="text-xs whitespace-nowrap text-muted-foreground">{BASIS[l.basis]}</td>
                        <td className={num}>
                          <Money value={l.amount} bare />
                          {l.standardAmount !== null && l.amount !== l.standardAmount && (
                            <span className={note}>
                              standard <Money value={l.standardAmount} bare />
                            </span>
                          )}
                        </td>
                        <td className={num}>
                          {l.kind === "tuition" ? (
                            <>
                              {t.terms.map((n, i) => (
                                <span key={i}>
                                  {i > 0 && " · "}
                                  <Money value={n} bare />
                                </span>
                              ))}
                              <br />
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
                          )}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-foreground/15 font-semibold">
                      <td>Total fee</td>
                      <td />
                      <td />
                      <td className={num} data-testid="total-fee">
                        <Money value={res.totals.year} bare />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            }
            fields={
              <>
                {version}
                <ul className="grid gap-2.5">
                  {v.lines.map((l) => (
                    <li key={l.key} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={`min-w-40 flex-1 ${l.removed ? "text-muted-foreground line-through" : ""}`}>
                        {l.label} <span className="text-xs text-muted-foreground">{BASIS[l.basis]}</span>
                      </span>
                      <input type="hidden" name={`shown.${l.key}`} value={l.amount} />
                      <input
                        name={`amount.${l.key}`}
                        defaultValue={l.amount}
                        inputMode="numeric"
                        required
                        aria-label={`${l.label} amount`}
                        className={`${inputClass} w-28! text-right`}
                      />
                      {l.kind === "tuition" ? (
                        <span className="w-10" />
                      ) : (
                        <label className="flex min-h-10 w-10 items-center justify-center gap-1">
                          <input
                            type="checkbox"
                            name={`remove.${l.key}`}
                            defaultChecked={l.removed}
                            aria-label={`Remove ${l.label}`}
                          />
                          ✕
                        </label>
                      )}
                    </li>
                  ))}
                </ul>
                <details className="text-sm">
                  <summary className="w-fit rounded-md font-medium text-primary">+ Add fee</summary>
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Fee">
                      <select name="addType" defaultValue="" className={inputClass}>
                        <option value="">Choose…</option>
                        {v.addable.map((ft) => (
                          <option key={ft.key} value={ft.key}>
                            {ft.label} ({BASIS[ft.basis]}, {formatMoney(ft.amount)})
                          </option>
                        ))}
                        <option value="one_off">One-off fee</option>
                      </select>
                    </Field>
                    <Field label="Name of a one-off fee">
                      <input name="addLabel" maxLength={60} className={inputClass} />
                    </Field>
                    <Field label="A one-off fee is charged">
                      <select name="addBasis" defaultValue="one_time" className={inputClass}>
                        <option value="one_time">One-time</option>
                        <option value="monthly">Monthly × 10</option>
                      </select>
                    </Field>
                    <Field label="Amount (blank: the fee type's own)">
                      <input name="addAmount" inputMode="numeric" className={inputClass} />
                    </Field>
                  </div>
                </details>
              </>
            }
          />

          <Card title="Tuition worked out" testId="tuition">
            <table className={cardTable}>
              <tbody>
                <tr>
                  <td>
                    Tuition in the list above{" "}
                    <span className="text-xs text-muted-foreground">
                      ({formatGrade(r.gradeName)} {formatAdmissionType(r.admissionType).toLowerCase()} rate)
                    </span>
                  </td>
                  <td className={num}>
                    <Money value={t.annual} />
                  </td>
                </tr>
                {t.percentAmount > 0 && (
                  <tr>
                    <td>
                      {percents.map((d) => `${d.name} ${d.percent}%`).join(" + ")}
                      {percents.length > 1 && ` = ${t.totalPercent}%`}
                    </td>
                    <td className={num}>
                      −<Money value={t.percentAmount} />
                    </td>
                  </tr>
                )}
                {v.discounts
                  .filter((d) => d.flatAmount > 0)
                  .map((d) => (
                    <tr key={d.id}>
                      <td>Flat discount, {d.name}</td>
                      <td className={num}>
                        −<Money value={d.flatAmount} />
                      </td>
                    </tr>
                  ))}
                <tr className="border-t-2 border-foreground/15 font-semibold">
                  <td>Tuition fee</td>
                  <td className={num}>
                    <Money value={t.net} />
                  </td>
                </tr>
                <tr>
                  <td className="text-xs text-muted-foreground">
                    Split 30% / 40% / 30%, whole dirhams. Term 3 takes any remainder so the terms add up.
                  </td>
                  <td className={num}>{t.terms.map((n) => formatMoney(n)).join(" · ")}</td>
                </tr>
              </tbody>
            </table>
          </Card>
        </div>

        <div className="grid content-start gap-5">
          <Card title="Yearly fee details" testId="yearly">
            <div className="overflow-x-auto">
              <table className={`${cardTable} [&_td]:px-1.5 [&_th]:px-1.5`}>
                <thead>
                  <tr>
                    <th>When</th>
                    <th className="text-right">Tuition (AED)</th>
                    <th className="text-right">Monthly fees (AED)</th>
                    <th className="text-right">Total (AED)</th>
                  </tr>
                </thead>
                <tbody>
                  {res.yearly.map((y) => (
                    <tr key={y.when} className={`border-t ${y.when === "Year" ? "font-semibold" : ""}`}>
                      <td>
                        {y.when}
                        {y.when === "On admission" && <span className={note}>one-time fees</span>}
                        {y.when.startsWith("Term") && <span className={note}>{y.months} months</span>}
                      </td>
                      <td className={num}>
                        <Money value={y.tuition} bare />
                      </td>
                      <td className={num}>
                        <Money value={y.monthly} bare />
                      </td>
                      <td className={num}>
                        <Money value={y.total} bare />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {monthly.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                Monthly fees = {monthly.map((l) => `${l.label} ${formatMoney(l.amount)}`).join(" + ")}, per month.
              </p>
            )}
          </Card>

          {open ? (
            <section
              className="rounded-xl border border-dashed border-primary/40 bg-muted p-5 text-sm"
              data-testid="on-approve"
            >
              <h2 className="mb-2 text-base font-semibold text-primary">⚙ On Approve</h2>
              <ul className="list-disc space-y-1 pl-5">
                <li>The fee list stops following the fee structure</li>
                <li>
                  Admission letter is generated automatically with these exact amounts and a line for each discount
                  given
                </li>
                <li>
                  Status → <b>Approved</b>; the student joins the step 3 queue
                </li>
              </ul>
              {!r.admissionNo && (
                <Alert tone="warning" className="mt-3">
                  Confirm the admission number on Details before approving.
                </Alert>
              )}
            </section>
          ) : (
            r.status === "approved" && (
              <Alert tone="success">
                This student is approved. Fees and discounts are kept in Fee collection.
                {enrolmentId && (
                  <>
                    {" "}
                    <Link
                      prefetch={false}
                      href={`/fee-collection/${enrolmentId}`}
                      className="font-medium underline underline-offset-4"
                    >
                      Open fees
                      <LinkPending />
                    </Link>
                  </>
                )}
              </Alert>
            )
          )}

          <Card title={`Changing ${first}'s fees changes ${first} only`}>
            <p className="text-sm">
              The list is {first}&apos;s own copy, made from the fee structure. No other student reads from it.
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Lines nobody changed keep following the fee structure until approval.</li>
              <li>
                Changed and added lines are {first}&apos;s alone; a later fee-structure change never overwrites them.
              </li>
              <li>After approval the list is kept in Fee collection.</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
