# UI redesign: progress in numbers

One column per stage (`docs/plans/ui-redesign.md` §9 and §11). Stages 1 and 2 were measured on their PRs (#107,
#109); this table starts at stage 3. Measured on the local stack after the e2e suite, `capture.sh` at 1440 x 900 and
`shots.mjs --375`, and `scan.mjs --summary`.

| Measure (target) | Audit | Stage 3 | Stage 4 |
|---|---|---|---|
| Badge implementations · hand-written pills (1 · 0) | 5 · 8 | 1 · 0 | 1 · 0 |
| `window.confirm` (0) | 1, behind 23 switches | 0 | 0 |
| Statuses on red (Rejected only) | Rejected, Withdrawn | Rejected | Rejected |
| Old status tokens · hand-tinted boxes outside `components/ui/` (0 · 0) | | 0 · 0 | 0 · 0 |
| Staff buttons at 32 or 36 px | | 152 of 153 (the 44 px one: the parent form's Save, reused for manual entry; stage 9) | unchanged |
| Pages wider than the window at 375 px (0) | | 0 of 54 | 0 of 54 |
| Shadow classes (2 tokens) | 4 | 7 classes in the scan (stage 3 left the hand-written ones on their screens) | 8 classes in the scan (this stage adds none; the count moved with the deleted files) |
| e2e: tests · `expect(` (never down) | | 58 → 58 · 592 → 604 | 58 → 58 · 604 → 605 |
| Staff inputs and selects at 32 or 36 px (2 heights; six from 32 to 47) | | | 36 px everywhere at 1440, but manual entry (the parent form's fields, 41 and 42 px; stage 9); a date's box is 36 px, its native input inside 34 |
| `<select` · `inputClass` · native date inputs under `app/(staff)` (0 · 0 · 0) | | | 0 · 0 · 0 (the scan's 3 native dates: `DateField` itself and the parent form) |
| Dates shown in the PC's own format (0; 12) | 12 | | 0: Collect fee shows "2 Dec 2026" |
| Hand-written empty states (0; 20) · tab implementations (1; 4) | 20 · 4 | | 0 · 1 (`Tabs`; `NavTabs` deleted) |
| Tab rows with a scroll box (0) | | | 0 (Submissions' Status row: overflow visible, no scrollbar) |
