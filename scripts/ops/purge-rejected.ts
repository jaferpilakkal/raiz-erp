// The retention job (docs/plans/M9.md § M9b task 4): run daily by .github/workflows/backup.yml after the backup.
// Env: DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY. Prints counts only.
import { purgeRejected } from "@/lib/workflows/retention";
import { sweepParts } from "@/lib/workflows/uploads";

const now = new Date();
purgeRejected(now)
  .then(async (r) => {
    const parts = await sweepParts(now); // document files staged more than a day ago (ADR-038)
    console.log(
      `retention: ${r.purged} rejected applications purged, ${r.photos} photos and ${r.documents} documents removed, ` +
        `${parts} staged files swept`,
    );
    process.exit(0);
  })
  .catch((e: unknown) => {
    console.error("retention failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
