import { describe, expect, it } from "vitest";
import { parsePosition, phoneState, tripAt } from "../positions";

const NOW = new Date("2027-10-25T10:02:00Z");
const SECONDS = String(NOW.getTime() / 1000);
const CODE = "a1b2c3";
const AT = { at: NOW, lat: 24.3005, lng: 54.645 };

/** As Traccar Client 10.x posts it (HttpUploader.kt of traccar_client_sdk 1.1.5). */
const formBody = (over: Record<string, string | undefined> = {}) => {
  const fields = { id: CODE, lat: "24.3005", lon: "54.645", timestamp: SECONDS, ...over };
  return new URLSearchParams(
    Object.entries(fields).filter((f): f is [string, string] => f[1] !== undefined),
  ).toString();
};
const form = (over: Record<string, string | undefined> = {}) =>
  parsePosition(
    new URLSearchParams(),
    formBody({ accuracy: "5.0", speed: "12.3", batt: "80", charge: "true", ...over }),
    "application/x-www-form-urlencoded; charset=UTF-8",
    NOW,
  );
/** As Traccar Client 9.x posts it (its location template). */
const jsonBody = (location: object = {}, device_id: unknown = CODE) =>
  JSON.stringify({
    device_id,
    location: {
      timestamp: NOW.toISOString(),
      coords: { latitude: 24.3005, longitude: 54.645, accuracy: 5, speed: -1, heading: -1, altitude: 3 },
      is_moving: true,
      battery: { level: 0.8, is_charging: true },
      extras: {},
      ...location,
    },
  });
const json = (body: string) => parsePosition(new URLSearchParams(), body, "application/json; charset=utf-8", NOW);

describe("what the phone sends", () => {
  it("reads a posted form, a query string and JSON, to the same position", () => {
    const kept = { code: CODE, position: AT };
    expect(form()).toEqual(kept);
    expect(parsePosition(new URLSearchParams(formBody()), "", null, NOW)).toEqual(kept);
    expect(json(jsonBody())).toEqual(kept);
  });

  it("reads the time in seconds, milliseconds or ISO with its zone", () => {
    for (const timestamp of [SECONDS, String(NOW.getTime()), "2027-10-25T10:02:00.000Z", "2027-10-25T14:02:00+04:00"])
      expect(form({ timestamp })?.position?.at, timestamp).toEqual(NOW);
  });

  it("takes a heartbeat without a fix, a time to come and one older than 30 days, and keeps none of them", () => {
    const nothing = { code: CODE, position: null };
    expect(form({ lat: undefined, lon: undefined })).toEqual(nothing);
    expect(json(jsonBody({ coords: undefined }))).toEqual(nothing);
    const at = (ms: number) => form({ timestamp: String(NOW.getTime() + ms) });
    expect(at(3 * 60_000)).toEqual(nothing);
    expect(at(-31 * 86_400_000)).toEqual(nothing);
    expect(at(60_000)!.position).not.toBeNull(); // a clock a little ahead
    expect(at(-29 * 86_400_000)!.position).not.toBeNull(); // sent late, after days offline
  });

  it.each([
    ["a place off the earth", { lat: "90.1" }],
    ["a longitude off the earth", { lon: "-180.5" }],
    ["NaN", { lat: "NaN" }],
    ["a blank", { lat: "" }],
    ["a half position", { lon: undefined }],
    ["no time", { timestamp: undefined }],
    ["a time that is no time", { timestamp: "yesterday" }],
    ["no code", { id: undefined }],
    ["an overlong code", { id: "a".repeat(201) }],
  ])("refuses %s", (_, over) => {
    expect(form(over)).toBeNull();
  });

  it("refuses JSON that is not a position", () => {
    for (const body of [
      "{",
      "null",
      "[]",
      "{}",
      jsonBody({ timestamp: undefined }),
      jsonBody({ coords: { latitude: 24.3 } }),
      jsonBody({ coords: { latitude: "24.3", longitude: 54.6 } }),
      jsonBody({ coords: { latitude: 91, longitude: 54.6 } }),
      jsonBody({}, 7),
    ])
      expect(json(body), body).toBeNull();
  });
});

describe("what the screens say of a phone", () => {
  const since = (minutes: number) => phoneState(true, new Date(NOW.getTime() - minutes * 60_000), NOW);

  it("says Connected up to five minutes, then how long there has been no signal", () => {
    expect(since(5)).toEqual({ heard: true, text: "Connected" });
    expect(since(6).text).toBe("No signal for 6 minutes");
    expect(since(21)).toEqual({ heard: false, text: "No signal for 21 minutes" });
    expect(since(60).text).toBe("No signal for 1 hour");
    expect(since(150).text).toBe("No signal for 2 hours");
    expect(since(3 * 1440).text).toBe("No signal for 3 days");
  });

  it("tells a phone never heard from no phone at all", () => {
    expect(phoneState(true, null, NOW).text).toBe("No signal yet");
    expect(phoneState(false, NOW, NOW).text).toBe("No phone");
  });

  it("names the trip of the hour", () => {
    const t = { morningFrom: "06:15:00", morningTo: "07:45:00", afternoonFrom: "13:30:00", afternoonTo: "15:15:00" };
    expect(["06:15", "07:45", "08:00", "14:02", "15:16"].map((c) => tripAt(t, c))).toEqual([
      "Morning",
      "Morning",
      null,
      "Afternoon",
      null,
    ]);
    expect(tripAt({ ...t, morningFrom: null, morningTo: null }, "07:00")).toBeNull();
  });
});
