// Integration tests talk to the local Supabase stack (pnpm exec supabase start).
import { afterAll } from "vitest";
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@127.0.0.1:44322/postgres";
process.env.SUPABASE_URL ??= "http://127.0.0.1:44321";
process.env.SUPABASE_PUBLISHABLE_KEY ??= "local";
process.env.SUPABASE_SECRET_KEY ??= "local";

// Families are left behind by the students a file deletes. Registered first, so it runs after the file's own afterAll.
afterAll(async () => {
  const { sql } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  // their mails and requests are insert-only, so those go with the triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`delete from email_send where family_id not in (select family_id from student)`);
    await tx.execute(sql`delete from family_request where family_id not in (select family_id from student)`);
  });
  await db().execute(sql`delete from guardian where family_id not in (select family_id from student)`);
  // and their logins, which the invitation with an admission letter makes
  await db().execute(sql`delete from family_link where family_id not in (select family_id from student)`);
  await db().execute(sql`delete from family_login where family_id not in (select family_id from student)`);
  await db().execute(sql`delete from family where id not in (select family_id from student)`);
});
