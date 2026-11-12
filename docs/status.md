# Status

_Last updated: 12 Nov 2026. Keep this file short; it is read at the start of every session._

## Phase
Phase 1 (Admission Portal). **Planning complete, no application code yet.**

## Done
- Wireframe v1.0 final (11 Nov 2026), client-agreed decision log on screen 13.
- Engineering foundation (12 Nov 2026): CLAUDE.md, requirements, data model, decisions (ADR-001 … ADR-013),
  architecture, standards, workflow, roadmap. Git repository initialised with these docs.

## In progress
Nothing.

## Next
1. User decisions below (only #1 gates M0; nothing gates M1).
2. Milestone **M0 Skeleton** and **M1 Fee engine** (independent; may run in parallel). See `docs/roadmap.md`.

## Decisions pending from the user
1. **Repository location.** This folder is inside OneDrive. Node projects (node_modules, .next, Docker volumes) do
   not belong in a synced folder. Recommendation: push to a private GitHub repo and clone to e.g. `C:\dev\raiz-erp`;
   this OneDrive folder then keeps only the client PDF and wireframe copies, or is retired. (ADR-012)
2. **Prototype Supabase project** `cbtmudxrfhymrbzdzpag` ("raizlearningcentre@gmail.com's Project", Mumbai, free
   plan, created March 2026): 19 tables from an earlier single-centre attempt, one test row each, RLS disabled on
   all, no migration history. Recommendation: leave it untouched, enable RLS on it (or pause it), and create a new
   project for production at M9. (ADR-010)
3. **Production plans and cost** (needed by M9, not before): Supabase Pro (about USD 25/month: daily backups, no
   pausing) and Vercel Pro (about USD 20/month; the Hobby plan forbids commercial use). Alternative: a small VPS with
   Coolify (about USD 5–10/month, more ops). (ADR-010)
4. **Client questions** in `docs/requirements.md` → section 6. None blocks M0–M3.

## How to update this file
Replace, do not append. Done: a few lines per milestone. In progress: what is literally mid-flight, with the branch
or file. Next: the following 1–3 steps. Anything historical goes into the milestone notes in `docs/roadmap.md`.
