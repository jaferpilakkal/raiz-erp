# UI redesign: progress in numbers

One column per stage (`docs/plans/ui-redesign.md` §9 and §11). Stages 1 and 2 were measured on their PRs (#107,
#109); this table starts at stage 3. Measured on the local stack after the e2e suite, `capture.sh` at 1440 x 900 and
`shots.mjs --375`, and `scan.mjs --summary`.

| Measure (target) | Audit | Stage 3 |
|---|---|---|
| Badge implementations · hand-written pills (1 · 0) | 5 · 8 | 1 · 0 |
| `window.confirm` (0) | 1, behind 23 switches | 0 |
| Statuses on red (Rejected only) | Rejected, Withdrawn | Rejected |
| Old status tokens · hand-tinted boxes outside `components/ui/` (0 · 0) | | 0 · 0 |
| Staff buttons at 32 or 36 px | | 152 of 153 (the 44 px one: the parent form's Save, reused for manual entry; stage 9) |
| Pages wider than the window at 375 px (0) | | 0 of 54 |
| Shadow classes (2 tokens) | 4 | 7 classes in the scan (stage 3 left the hand-written ones on their screens) |
| e2e: tests · `expect(` (never down) | | 58 → 58 · 592 → 604 |
