import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser, type SessionUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { busById, crewBuses, crewById } from "@/lib/db/transport/buses";
import { busInstitutionFor } from "@/lib/db/transport/scope";
import { signedUrl } from "@/lib/documents/read";

/** Whether R6 of this bus opens for them. */
async function opens(user: SessionUser, busId: string) {
  const institutionId = await busInstitutionFor(user, busId);
  return !!institutionId && authorize(user, "transport.manage", { institutionId }).ok;
}

/** A paper or photo of the bus itself: the id is the bus's. */
const ofBus = (column: "mulkiyahPath" | "photo1Path" | "photo2Path") => async (user: SessionUser, id: string) =>
  (await opens(user, id)) ? ((await busById(id))?.[column] ?? null) : null;

/** A driver's or supervisor's: the id is theirs, and they are on a bus the user may open. */
const ofCrew = (column: "licencePath" | "emiratesIdPath" | "photoPath") => async (user: SessionUser, id: string) => {
  for (const busId of await crewBuses(id)) if (await opens(user, busId)) return (await crewById(id))?.[column] ?? null;
  return null;
};

const KINDS = new Map([
  ["mulkiyah", ofBus("mulkiyahPath")],
  ["photo1", ofBus("photo1Path")],
  ["photo2", ofBus("photo2Path")],
  ["licence", ofCrew("licencePath")],
  ["emirates-id", ofCrew("emiratesIdPath")],
  ["photo", ofCrew("photoPath")],
]);

/** GET one of the Transportation portal's files: checked as the bus's page that links it (decision 11). */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { kind, id } = await params;
  const read = z.uuid().safeParse(id).success ? KINDS.get(kind) : undefined;
  const path = read ? await read(user, id) : null;
  const url = path ? await signedUrl("transport", path, 60) : null;
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}
