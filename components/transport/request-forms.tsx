"use client";

import { useState } from "react";
import { DialogForm } from "@/components/books/DialogForm";
import { FeeLine, Full, seats } from "@/components/transport/change-forms";
import { DescriptionList } from "@/components/ui/description-list";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { acceptRequestAction, declineRequestAction } from "@/lib/actions/transport-requests";
import type { RouteChoice } from "@/lib/db/transport/places";

/** R8's Accept: what will change, the route of a start, and what it does to the fees. */
export function AcceptForm({
  requestId,
  seen,
  closeHref,
  firstName,
  facts,
  routes,
  areaName,
  stops,
  difference,
}: {
  requestId: string;
  /** `childStamp` of the child as the window was opened. */
  seen: string;
  closeHref: string;
  firstName: string;
  facts: { label: string; value: string }[];
  /** A start's routes that cover its area; undefined for a stop or a skip. */
  routes?: RouteChoice[];
  areaName: string | null;
  /** A stop: after a month ridden, or of a child who never rode. */
  stops?: "after" | "never";
  difference: number;
}) {
  // the only one is filled in; of several the coordinator picks (gap 20)
  const [routeId, setRouteId] = useState(routes?.length === 1 ? routes[0]!.id : "");
  const route = routes?.find((r) => r.id === routeId);
  const full = !!route && route.taken >= route.seats;
  return (
    <DialogForm action={acceptRequestAction.bind(null, requestId)} submit="Accept" closeHref={closeHref}>
      <input type="hidden" name="shown" value={difference} />
      <input type="hidden" name="seen" value={seen} />
      <DescriptionList items={facts} />
      {routes && (
        <Field
          label="Route"
          hint={
            routes.length
              ? `Can be left for later. ${firstName} then shows as “Not assigned”.`
              : `No route covers ${areaName} yet: ${firstName} shows as “Not assigned”.`
          }
        >
          <Select name="routeId" value={routeId} onChange={(e) => setRouteId(e.target.value)}>
            <option value="">To be assigned later</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {seats(r)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <FeeLine difference={difference} detail="" />
      {full && (
        <>
          <Full bus={route.busNumber} />
          <Field label="Reason" required>
            <Textarea name="fullReason" rows={2} maxLength={500} required />
          </Field>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {stops === "never" && `${firstName} never rode, so no month is billed. `}
        {stops && `If ${firstName} has re-registered, next year’s transport stops too. `}
        The parent’s own words are kept as the reason.
      </p>
    </DialogForm>
  );
}

/** R8's Decline: only with a reason for the parent. */
export function DeclineForm({ requestId, closeHref }: { requestId: string; closeHref: string }) {
  return (
    <DialogForm action={declineRequestAction.bind(null, requestId)} submit="Decline" closeHref={closeHref} danger>
      <Field label="Reason for the parent" required hint="The parent gets an email with your reason.">
        <Textarea name="reason" rows={3} maxLength={500} required />
      </Field>
    </DialogForm>
  );
}
