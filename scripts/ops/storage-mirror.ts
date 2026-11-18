// Copies every Storage bucket to a folder and back (docs/plans/M9.md § M9b: the backup and the restore drill).
//   tsx scripts/ops/storage-mirror.ts download <dir>   every object of every bucket, plus manifest.json
//   tsx scripts/ops/storage-mirror.ts upload <dir>     recreates missing buckets with their settings, uploads objects
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Prints counts only, never a path or a key.
import { createClient } from "@supabase/supabase-js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

type Bucket = { id: string; public: boolean; file_size_limit: number | null; allowed_mime_types: string[] | null };
type Manifest = { buckets: Bucket[]; objects: { bucket: string; path: string; contentType: string }[] };

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

// Its own client, not lib/auth/supabase: lib/env would demand DATABASE_URL and the anon key, which this script never uses.
const sb = createClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function listAll(bucket: string, prefix = ""): Promise<{ path: string; contentType: string }[]> {
  const out: { path: string; contentType: string }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    for (const e of data) {
      const path = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.id === null)
        out.push(...(await listAll(bucket, path))); // a folder
      else out.push({ path, contentType: (e.metadata?.mimetype as string) ?? "application/octet-stream" });
    }
    if (data.length < 1000) return out;
  }
}

async function download(dir: string) {
  await mkdir(dir, { recursive: true }); // empty buckets (a new project) still get a manifest
  const { data: buckets, error } = await sb.storage.listBuckets();
  if (error) throw error;
  const manifest: Manifest = { buckets: [], objects: [] };
  for (const b of buckets) {
    manifest.buckets.push({
      id: b.id,
      public: b.public,
      file_size_limit: b.file_size_limit ?? null,
      allowed_mime_types: b.allowed_mime_types ?? null,
    });
    for (const o of await listAll(b.id)) {
      const { data, error: e } = await sb.storage.from(b.id).download(o.path);
      if (e) throw e;
      const file = join(dir, b.id, o.path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await data.arrayBuffer()));
      manifest.objects.push({ bucket: b.id, ...o });
    }
  }
  await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`storage: ${manifest.buckets.length} buckets, ${manifest.objects.length} objects downloaded`);
}

async function upload(dir: string) {
  const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")) as Manifest;
  const { data: existing, error } = await sb.storage.listBuckets();
  if (error) throw error;
  for (const b of manifest.buckets) {
    if (existing.some((e) => e.id === b.id)) continue;
    const { error: e } = await sb.storage.createBucket(b.id, {
      public: b.public,
      fileSizeLimit: b.file_size_limit ?? undefined,
      allowedMimeTypes: b.allowed_mime_types ?? undefined,
    });
    if (e) throw e;
  }
  for (const o of manifest.objects) {
    const body = await readFile(join(dir, o.bucket, o.path));
    const { error: e } = await sb.storage
      .from(o.bucket)
      .upload(o.path, body, { contentType: o.contentType, upsert: true });
    if (e) throw e;
  }
  console.log(`storage: ${manifest.buckets.length} buckets, ${manifest.objects.length} objects uploaded`);
}

const [mode, dir] = process.argv.slice(2);
if (!dir || (mode !== "download" && mode !== "upload")) {
  console.error("usage: storage-mirror.ts download|upload <dir>");
  process.exit(2);
}
(mode === "download" ? download(dir) : upload(dir)).catch((e: unknown) => {
  console.error("storage-mirror failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
