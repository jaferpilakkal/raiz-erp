# On a phone: Raiz works like an app

The plan of ADR-062, branch `claude/mobile-app`, one pull request, no migration, no new dependency. **How each part looks on a phone** is
`docs/design-system.md` → On a phone; what a page holds does not change (ADR-018).

**Asked** (the owner, 26 Dec 2026, on the installed app): "I want imporvements in mobile view. Currently it feels like a we app on deskopt", "1 big issue
is to eliminate horizontal scrolling, currently there is horizontal scrolling everywhere", "introduding a logo at the initial load", "I want you to check
and verify every page". With it came a review of a few screenshots by ChatGPT: lists instead of tables, a sheet for filters, a compact top bar, a bar at
the foot, sections that fold, larger controls, and the desktop left as it is.

**Measured before**, at 375 px on fictional data: 137 of 372 pages scrolled sideways (87 of 235 on the HR data set, 50 of 137 on the school's).

## Tasks
- [x] **1. Nothing scrolls sideways.** `Table` is a list below 768 px; each wide table's columns say where they stand (`phone`). Test:
  `tests/e2e/phone.spec.ts`, which follows the links from where a login lands.
- [x] **2. The menu.** A bar at the foot with the portal's first four links and Menu; logo, bell and initials on top; one way back in place of the breadcrumb.
- [x] **3. Filters** in a sheet behind one button, what is on as chips (`filter-chips`).
- [x] **4. Dialogs** come up from the foot; settings' sections fold (`LockSection` with `fold`); a list and its record are two screens (`open-record`).
- [x] **5. Sizes for a finger**: controls 44 px, 16 px of air, text that does not make an iPhone zoom.
- [x] **6. The opening picture** (`lib/opening.ts`): `/` and `/family/open` answer with the logo and go on at once; an iPhone's own start pictures.
- [x] **7. Every page looked at**, before and after, as super admin, officer, coordinator, class teacher, transport coordinator, HR, accountant, a staff
  member without a role, and parent: 0 of 529 pages wider than the phone, no error page.

## Its look, two rounds later (27 Dec 2026)
- [x] **The samples' shapes** (ADR-063, [#387](https://github.com/jaferpilakkal/raiz-erp/pull/387)): soft shapes, initials, pills, amounts with "AED".
- [x] **A composition of its own** (ADR-064, branch `claude/phone-design`): surfaces in place of lines, each kind of list composed by what it lists,
  folded sections, a record's actions at the foot. Every page photographed again, before and after, and the desktop compared with `main`.

## What was not taken from the review
| Suggestion | Why |
|---|---|
| An "Edit" action on each program and grade | The word appears nowhere in Raiz; a saved section is behind its small switch (`CLAUDE.md`, lock switch) |
| Submission dates and other new facts on a list | A list shows the columns its drawing has, no more and no fewer (ADR-018) |
| A phone emulator or a mobile MCP server | An iPhone simulator needs a Mac; the app is a website, so a browser with a phone's size, touch and engine shows the same pages |

## Later, each its own decision
Phone notifications and use without internet (ADR-061).
