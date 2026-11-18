// The retention job (docs/plans/M9.md § M9b task 4): run daily by .github/workflows/backup.yml after the backup.
// Env: DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Prints counts only.
import { purgeRejected } from "@/lib/workflows/retention";

purgeRejected(new Date())
  .then((r) => {
    console.log(`retention: ${r.purged} rejected applications purged, ${r.photos} photos removed`);
    process.exit(0);
  })
  .catch((e: unknown) => {
    console.error("retention failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
