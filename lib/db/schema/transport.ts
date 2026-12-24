// The Transportation portal's own tables (stage 3, decision 1): written only by lib/workflows/transport/.
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { enrolment } from "./admission";
import { staffMember } from "./hr";
import { area, institution } from "./masters";

/** A file under its record's id in the private bucket `transport`: its path and its name are there together. */
const isFile = (path: AnyPgColumn, name: AnyPgColumn, id: AnyPgColumn) =>
  sql`(${path} is null) = (${name} is null) and coalesce(${path} like ${id}::text || '/%' and ${path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg)$', true)`;

/** A bus: one record for every institution that uses it, the rule's one exception (A13, ADR-048). Removed, never deleted. */
export const bus = pgTable(
  "bus",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** As the school calls it, like "Bus 1". */
    number: text("number").notNull(),
    plate: text("plate").notNull(),
    /** For each of its trips. */
    seats: smallint("seats").notNull(),
    mulkiyahPath: text("mulkiyah_path"),
    mulkiyahName: text("mulkiyah_name"),
    photo1Path: text("photo1_path"),
    photo1Name: text("photo1_name"),
    photo2Path: text("photo2_path"),
    photo2Name: text("photo2_name"),
    /** Parents see the bus on the map only at these times (R6). */
    morningFrom: time("morning_from"),
    morningTo: time("morning_to"),
    afternoonFrom: time("afternoon_from"),
    afternoonTo: time("afternoon_to"),
    /** The sha-256 of the tracking phone's code, which itself is never kept (R6); null while no phone is registered. */
    phoneCodeHash: text("phone_code_hash").unique("bus_phone_code_once"),
    phoneCodeAt: timestamp("phone_code_at", { withTimezone: true }),
    addedBy: uuid("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    // one vehicle, one record: spaces and capitals aside
    uniqueIndex("bus_plate_live")
      .on(sql`upper(regexp_replace(${t.plate}, '\\s', '', 'g'))`)
      .where(sql`${t.removedAt} is null`),
    check("bus_named", sql`trim(${t.number}) <> '' and trim(${t.plate}) <> ''`),
    check("bus_seats", sql`${t.seats} between 1 and 100`),
    check("bus_mulkiyah", isFile(t.mulkiyahPath, t.mulkiyahName, t.id)),
    check("bus_photo1", isFile(t.photo1Path, t.photo1Name, t.id)),
    check("bus_photo2", isFile(t.photo2Path, t.photo2Name, t.id)),
    check(
      "bus_morning",
      sql`(${t.morningFrom} is null) = (${t.morningTo} is null) and coalesce(${t.morningFrom} < ${t.morningTo}, true)`,
    ),
    check(
      "bus_afternoon",
      sql`(${t.afternoonFrom} is null) = (${t.afternoonTo} is null) and coalesce(${t.afternoonFrom} < ${t.afternoonTo}, true)`,
    ),
    check("bus_removed", sql`(${t.removedAt} is null) = (${t.removedBy} is null)`),
    check("bus_phone", sql`(${t.phoneCodeHash} is null) = (${t.phoneCodeAt} is null)`),
  ],
);

/**
 * Where a bus's phone said it was (R10; decision 12). A stream, not a record: not audited, and the daily run deletes
 * what is older than 30 days. One for each bus and moment, so a position sent twice is kept once.
 */
export const busPosition = pgTable(
  "bus_position",
  {
    busId: uuid("bus_id")
      .notNull()
      .references(() => bus.id),
    /** By the phone's clock. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.busId, t.at] }), // and the latest of each bus
    index("bus_position_at").on(t.at),
    check("bus_position_on_earth", sql`${t.lat} between -90 and 90 and ${t.lng} between -180 and 180`),
  ],
);

/** Who uses a bus. One taken off keeps its row, which its old routes still name; taken on again, the row is live again. */
export const busInstitution = pgTable(
  "bus_institution",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    busId: uuid("bus_id")
      .notNull()
      .references(() => bus.id),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [unique("bus_institution_once").on(t.busId, t.institutionId)],
);

export const busCrewRole = pgEnum("bus_crew_role", ["driver", "supervisor"]);

/**
 * A driver or a supervisor: a person outside staff, with their own papers (B7, DR-38), so a new driver never gets the
 * old one's. `staffId` ties the school's own employee; it is set by itself, never shown and never a right.
 */
export const busCrew = pgTable(
  "bus_crew",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    role: busCrewRole("role").notNull(),
    fullName: text("full_name").notNull(),
    mobile: text("mobile").notNull(),
    staffId: uuid("staff_id").references(() => staffMember.id),
    licencePath: text("licence_path"),
    licenceName: text("licence_name"),
    emiratesIdPath: text("emirates_id_path"),
    emiratesIdName: text("emirates_id_name"),
    photoPath: text("photo_path"),
    photoName: text("photo_name"),
  },
  (t) => [
    unique("bus_crew_id_role").on(t.id, t.role),
    check("bus_crew_named", sql`trim(${t.fullName}) <> '' and trim(${t.mobile}) <> ''`),
    check("bus_crew_licence", isFile(t.licencePath, t.licenceName, t.id)),
    check("bus_crew_emirates_id", isFile(t.emiratesIdPath, t.emiratesIdName, t.id)),
    check("bus_crew_photo", isFile(t.photoPath, t.photoName, t.id)),
    // the papers are a driver's, the photo a supervisor's (R6)
    check(
      "bus_crew_papers",
      sql`case when ${t.role} = 'driver' then ${t.photoPath} is null else num_nonnulls(${t.licencePath}, ${t.emiratesIdPath}) = 0 end`,
    ),
  ],
);

/** Who drove or supervised which bus, from and until. One of each a day (hand-written: drizzle has no exclusion constraint). */
export const busCrewTurn = pgTable(
  "bus_crew_turn",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    busId: uuid("bus_id")
      .notNull()
      .references(() => bus.id),
    crewId: uuid("crew_id").notNull(),
    role: busCrewRole("role").notNull(),
    fromDay: date("from_day").notNull(),
    /** The last day; null while it runs. */
    untilDay: date("until_day"),
  },
  (t) => [
    foreignKey({
      columns: [t.crewId, t.role],
      foreignColumns: [busCrew.id, busCrew.role],
      name: "bus_crew_turn_crew_fk",
    }),
    index("bus_crew_turn_crew").on(t.crewId),
    check("bus_crew_turn_days", sql`${t.fromDay} <= ${t.untilDay}`),
  ],
);

/** A route of one institution, on one trip of one bus that institution uses (R7). Removed, never deleted. */
export const busRoute = pgTable(
  "bus_route",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    busId: uuid("bus_id").notNull(),
    name: text("name").notNull(),
    /** 1, or 2 when the bus drives twice: the routes of a trip share its seats and its pick-up order. */
    trip: smallint("trip").notNull().default(1),
    addedBy: uuid("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    foreignKey({
      columns: [t.busId, t.institutionId],
      foreignColumns: [busInstitution.busId, busInstitution.institutionId],
      name: "bus_route_bus_fk",
    }),
    unique("bus_route_id_institution").on(t.id, t.institutionId),
    index("bus_route_bus").on(t.busId),
    uniqueIndex("bus_route_name_live")
      .on(t.institutionId, sql`lower(${t.name})`)
      .where(sql`${t.removedAt} is null`),
    check("bus_route_named", sql`trim(${t.name}) <> ''`),
    check("bus_route_trip", sql`${t.trip} in (1, 2)`),
    check("bus_route_removed", sql`(${t.removedAt} is null) = (${t.removedBy} is null)`),
  ],
);

/** The areas a route covers, of the route's own institution; an area can be on several routes. */
export const busRouteArea = pgTable(
  "bus_route_area",
  {
    routeId: uuid("route_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    areaId: uuid("area_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.routeId, t.areaId] }),
    foreignKey({
      columns: [t.routeId, t.institutionId],
      foreignColumns: [busRoute.id, busRoute.institutionId],
      name: "bus_route_area_route_fk",
    }),
    foreignKey({
      columns: [t.areaId, t.institutionId],
      foreignColumns: [area.id, area.institutionId],
      name: "bus_route_area_area_fk",
    }),
  ],
);

/**
 * A child's place on a route, from and until (stage 3, decision 4). It has its own area and pick-up point, so a list of
 * October still says where the child stood in October. One a day for each enrolment (hand-written exclusion constraint).
 * Ended, or cancelled when it had not begun; never deleted.
 */
export const busPlace = pgTable(
  "bus_place",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    routeId: uuid("route_id").notNull(),
    areaId: uuid("area_id").notNull(),
    pickupPoint: text("pickup_point"),
    /** The child's pin while this place had the present point: a place left behind by a new one keeps the old pin. */
    pinLat: doublePrecision("pin_lat"),
    pinLng: doublePrecision("pin_lng"),
    /** The order on the trip of the route's bus, both institutions together. The number shown is the rank by it. */
    position: integer("position").notNull(),
    firstDay: date("first_day").notNull(),
    /** Null: to the year's end. */
    lastDay: date("last_day"),
    addedBy: uuid("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
      name: "bus_place_enrolment_fk",
    }),
    foreignKey({
      columns: [t.routeId, t.institutionId],
      foreignColumns: [busRoute.id, busRoute.institutionId],
      name: "bus_place_route_fk",
    }),
    foreignKey({
      columns: [t.areaId, t.institutionId],
      foreignColumns: [area.id, area.institutionId],
      name: "bus_place_area_fk",
    }),
    index("bus_place_route").on(t.routeId),
    check("bus_place_days", sql`${t.firstDay} <= ${t.lastDay}`),
    check("bus_place_pin", sql`(${t.pinLat} is null) = (${t.pinLng} is null)`),
  ],
);

/** What happened to a child's transport (R3's Activity): a sentence, the reason, who and when. Insert-only. */
export const transportNote = pgTable(
  "transport_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id")
      .notNull()
      .references(() => enrolment.id),
    summary: text("summary").notNull(),
    reason: text("reason"),
    /** A new area, a new point or a stop: next year takes it too, or has it to look at (gap 9). */
    follows: boolean("follows").notNull().default(false),
    /** A member of staff, or the parent's sign-in (who has no profile), as `transport_request.asked_by`. */
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("transport_note_enrolment_created").on(t.enrolmentId, t.createdAt)],
);

export const transportRequestKind = pgEnum("transport_request_kind", ["start", "stop", "skip"]);
export const transportRequestOutcome = pgEnum("transport_request_outcome", [
  "accepted",
  "declined",
  "closed",
  "taken_back",
]);

/** A parent's request (R8; stage 3, decision 10): ended once, never deleted (triggers), as a leave request is. */
export const transportRequest = pgTable(
  "transport_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    kind: transportRequestKind("kind").notNull(),
    /** Where a start is asked from, and only a start. */
    areaId: uuid("area_id"),
    pickupPoint: text("pickup_point"),
    /** Months of the plan's year: to ride (start), to skip (skip), or that come off, the first one on (stop). */
    months: integer("months").notNull(),
    /** The parent's own words. */
    note: text("note"),
    askedBy: uuid("asked_by").notNull(),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull().defaultNow(),
    /** Null while it waits. */
    outcome: transportRequestOutcome("outcome"),
    answerReason: text("answer_reason"),
    answeredBy: uuid("answered_by"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
      name: "transport_request_enrolment_fk",
    }),
    foreignKey({
      columns: [t.areaId, t.institutionId],
      foreignColumns: [area.id, area.institutionId],
      name: "transport_request_area_fk",
    }),
    // one waiting for each child (gap 16); the workflow refuses one of another year of theirs too
    uniqueIndex("transport_request_waiting")
      .on(t.enrolmentId)
      .where(sql`${t.outcome} is null`),
    check(
      "transport_request_start",
      sql`(${t.kind} = 'start') = (${t.areaId} is not null) and (${t.areaId} is null) = (${t.pickupPoint} is null) and trim(${t.pickupPoint}) <> ''`,
    ),
    check("transport_request_months", sql`${t.months} > 0`),
    check("transport_request_note", sql`trim(${t.note}) <> ''`),
    // the night a school year ends closes what still waits, and nobody did it
    check(
      "transport_request_answered",
      sql`num_nonnulls(${t.outcome}, ${t.answeredBy}, ${t.answeredAt}) = any (case when ${t.outcome} = 'closed' then array[2, 3] else array[0, 3] end) and (${t.outcome} is null) = (${t.answeredAt} is null)`,
    ),
    check(
      "transport_request_answer_reason",
      sql`(${t.outcome} is not distinct from 'declined') = (coalesce(trim(${t.answerReason}), '') <> '')`,
    ),
  ],
);
