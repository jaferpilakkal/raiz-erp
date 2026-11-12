# Status

_Last updated: 12 Nov 2026. Keep this file short; it is read at the start of every session._

## Phase
Phase 1 (Admission Portal). **Planning complete, no application code yet.**

## Done
- Wireframe v1.0 final (11 Nov 2026), client-agreed decision log on screen 13.
- Engineering foundation (12 Nov 2026): CLAUDE.md, requirements, data model, decisions (ADR-001 … ADR-013),
  architecture, standards, workflow, roadmap. Git repository initialised with these docs.
- Production Supabase target chosen (12 Nov 2026, user): org **"Raiz ERP"**, project **"Raiz ERP Project"**
  (ref `rnnndjssawuvvqotqgte`). Connector re-authorised; project verified empty. The 2026 prototype project is out
  of bounds (rule in CLAUDE.md).

## In progress
Nothing.

## Next
1. User decisions below (only #1 gates M0; nothing gates M1).
2. Milestone **M0 Skeleton** and **M1 Fee engine** (independent; may run in parallel). See `docs/roadmap.md`.

## Decisions pending from the user
1. **Repository location.** This folder is inside OneDrive. Node projects (node_modules, .next, Docker volumes) do
   not belong in a synced folder. Recommendation: push to a private GitHub repo and clone to e.g. `C:\dev\raiz-erp`;
   this OneDrive folder then keeps only the client PDF and wireframe copies, or is retired. (ADR-012)
2. **Project region.** "Raiz ERP Project" (ref `rnnndjssawuvvqotqgte`, created 10 Nov 2026, free plan, empty
   schema, Postgres 17.11 — verified 12 Nov 2026) sits in **`ap-southeast-2` (Sydney)**. Abu Dhabi ↔ Sydney adds
   roughly 200 ms to every request; `ap-south-1` (Mumbai) is about 40 ms. A region cannot be changed in place.
   Recommendation: delete it and recreate "Raiz ERP Project" in South Asia (Mumbai) now, while it is empty; the ref
   in these docs then changes. Separately: the prototype project `cbtmudxrfhymrbzdzpag` still has RLS disabled on
   19 tables; enable RLS on it or pause it. (ADR-010)
3. **Production plans and cost** (needed by M9, not before): Supabase Pro (about USD 25/month: daily backups, no
   pausing) and Vercel Pro (about USD 20/month; the Hobby plan forbids commercial use). Alternative: a small VPS with
   Coolify (about USD 5–10/month, more ops). (ADR-010)
4. **Client questions** in `docs/requirements.md` → section 6. None blocks M0–M3.

## How to update this file
Replace, do not append. Done: a few lines per milestone. In progress: what is literally mid-flight, with the branch
or file. Next: the following 1–3 steps. Anything historical goes into the milestone notes in `docs/roadmap.md`.
