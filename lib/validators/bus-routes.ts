import { z } from "zod";

const fields = {
  name: z.string().trim().min(1, "Enter a name for the route").max(60, "A shorter name, please"),
  busId: z.uuid("Choose a bus"),
  areaIds: z.array(z.uuid()).min(1, "Choose at least one area").max(100),
  trip: z.enum(["1", "2"], { error: "Choose the trip" }).transform(Number),
};

export const addRouteInput = z.object({ institutionId: z.uuid(), ...fields });
export type AddRouteInput = z.output<typeof addRouteInput>;

/** A route behind the switch; `seen` is `routeStamp` of what the form showed. */
export const saveRouteInput = z.object({ routeId: z.uuid(), seen: z.string().max(64), ...fields });
export type SaveRouteInput = z.output<typeof saveRouteInput>;

export const removeRouteInput = z.object({ routeId: z.uuid() });
export type RemoveRouteInput = z.output<typeof removeRouteInput>;
