---
name: Raiz ERP
description: Raiz on paper and Raiz on screen are one school
colors:
  brand-purple: "#743c9d"
  brand-purple-hover: "#5c2e7e"
  brand-deep: "#361f53"
  brand-green: "#00ab7b"
  brand-yellow: "#ffd43f"
  ink: "#231b2e"
  ink-secondary: "#5d5569"
  ink-hint: "#6f667c"
  surface: "#ffffff"
  surface-sunken: "#f8f6fb"
  surface-selected: "#efe9f5"
typography:
  page-title:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
  total:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: "1.75rem"
  dialog-title:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  part-label:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
  body:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  hint:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
  parent-title:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  parent-label:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.625rem"
  parent-body:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  paper-preview:
    fontFamily: "Poppins, system-ui, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 400
    lineHeight: "0.875rem"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.brand-purple}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  button-primary-hover:
    backgroundColor: "{colors.brand-purple-hover}"
  owed-tile:
    backgroundColor: "{colors.brand-deep}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  parent-part-label:
    backgroundColor: "{colors.brand-yellow}"
    textColor: "{colors.brand-deep}"
    rounded: "{rounded.lg}"
---

# Design System: Raiz ERP

**The rules are in [`docs/design-system.md`](docs/design-system.md), the one place they are kept.** This page is their
summary for a design tool or a new session; where the two differ, `docs/design-system.md` is right. Who the product is for:
[`PRODUCT.md`](PRODUCT.md). The look in full: the sample pages in `docs/design/brand-audit/samples/`. A new portal starts
from the "New portal checklist" in `docs/design-system.md`.

## Overview

**Raiz on paper and Raiz on screen are one school.** A parent holds a brochure, a child wears the uniform, an officer opens
the ERP: the same purple, the same letters, the same roots. A person at the desk works in it all day, so the brand sits in
the frame and the type, and the working area stays white, quiet and quick to read.

1. The brand book's four colours, exactly, each with one job.
2. One typeface, Poppins, in two weights; amounts in digits of one width, so money lines up.
3. Lines and space, not boxes. A box means: this is open for changes, or this floats.
4. One thing stands out on a page: one primary button, and one dark tile, always "Pending now".
5. An institution has its colour, always beside its name: Raiz Global green, Raiz Learning Centre purple.

## Colors

- **Purple**: the primary button, links, part labels, the current page. **Deep purple**: the staff menu, page titles, the
  "Pending now" tile. **Green**: shapes only, never text. **Yellow**: on purple, and behind a part label on the parent form.
- Greys carry a little of the purple. Status has five colours of its own, apart from the brand, each a dot and a word.

## Typography

Poppins Regular and SemiBold, six sizes, set once for staff screens (dense) and once for parents (comfortable, 16 px text,
44 px controls, the `parent-` values above). `paper-preview` is only for the previews of printed papers.

## Layout

Five page templates: List, Record, Form, Settings, Dashboard. Nothing scrolls sideways at 375 px.

## Elevation & Depth

Flat. Two shadows, only under what floats: a menu, a dialog, the bar of selected rows.

## Shapes

Nothing is rounder than 8 px, but on a phone (white surfaces of 16 px on a pale lilac ground, and a status in a pill: ADR-063, ADR-064). The ribbon, the root mark and the pupils' photo are the brand's own files and have fixed places.

## Components

`components/ui/`, one file each, listed in `docs/design-system.md`. A page composes them and writes no look of its own.

## Do's and Don'ts

- **Do** say why a list is empty, name one thing one way, and show values as words and money.
- **Don't** add a colour, a size, a weight, a shadow or a corner outside the tokens: `pnpm lint` refuses it.
- **Don't** use a tinted pill, a card round every part, a second dark tile, or the word the lock switch replaces.
