---
name: Resumely web
description: Calm light interface, one deep blue, round controls, English and Hebrew.
colors:
  primary: "hsl(216 65% 33%)"
  primary-foreground: "hsl(210 40% 99%)"
  background: "hsl(210 30% 98%)"
  foreground: "hsl(215 28% 17%)"
  card: "hsl(0 0% 100%)"
  secondary: "hsl(204 78% 94%)"
  muted: "hsl(212 30% 94%)"
  muted-foreground: "hsl(215 14% 40%)"
  accent: "hsl(156 53% 94%)"
  accent-foreground: "hsl(156 55% 21%)"
  destructive: "hsl(0 84% 60%)"
  border: "hsl(214 26% 86%)"
typography:
  display:
    fontFamily: "Geist, Avenir Next, Segoe UI, system-ui, sans-serif"
    fontSize: "1.875rem, 3rem from md"
    fontWeight: 700
  headline:
    fontSize: "1.5rem, 2.25rem from md"
    fontWeight: 700
  title:
    fontSize: "1.25rem, 1.5rem from md"
    fontWeight: 600
  body:
    fontFamily: "Geist, Avenir Next, Segoe UI, system-ui, sans-serif"
    lineHeight: 1.5
  body-rtl:
    fontFamily: "Heebo, Geist, Assistant, system-ui, sans-serif"
rounded:
  sm: "1rem"
  md: "1.125rem"
  lg: "1.25rem"
  card: "1.5rem"
  control: "9999px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.control}"
    padding: "12px 24px"
    height: "48px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "32px"
  input:
    backgroundColor: "{colors.background}"
    rounded: "{rounded.control}"
    height: "48px"
---

# Design System: Resumely web

Last updated: 2026-12-25. Taken from `src/app/globals.css` and `src/components/ui/`. If this page and the code disagree, the code is right: fix this page in the same PR.

## Overview

A quiet, light workspace for someone under stress. Cool near-white background, white cards, one deep blue for action. Color marks what to do next, it does not decorate. Product screens stay calm; the landing page may use larger type, not more colors.

## Colors

- **Deep blue** (`--color-primary`): main button, links. Hover is `bg-primary/90`. One main button per view. 8.4:1 on the background.
- **Pale blue** (`--color-secondary`): quiet fills and second-level buttons.
- **Pale green** (`--color-accent`) with dark green text: matched, done, good news. Not a second action color.
- **Red** (`--color-destructive`): delete and real errors only. Never for a low Match Score, which is information.
- **Text**: `--color-foreground` for content, `--color-muted-foreground` for help text (5.8:1). Nothing lighter for words.

Use the token classes (`bg-primary`, `text-muted-foreground`). No new hex values in components.

## Typography

Geist for English, Heebo for Hebrew; `[dir="rtl"]` switches the font. Bold headings with tight tracking, plain body. Form fields should show at 16px on phones, or iPhones zoom in. Check it: `ui/input.tsx` sets `text-sm`. Keep reading text under 75 characters a line.

## Elevation

Almost flat. Cards have a 2px border and a small shadow. Depth comes from white on tinted background. No glow, no glass, no gradient text.

## Components

- **Buttons** (`ui/button.tsx`): pill shape, 48px high by default. Use the existing variants. The `sm` size is 40px, so do not use it for a main phone action.
- **Cards** (`ui/card.tsx`): 24px corners, 32px padding. Never a card inside a card.
- **Fields** (`ui/input.tsx`): pill shape, always with a visible label. The placeholder is not the label.
- **States**: loading, empty and error are part of the component. An error says what to do next.
- New pieces start from `src/components/ui`.

## Do's and Don'ts

- **Do** build with start and end spacing (`ms-`, `me-`, `ps-`, `pe-`) so Hebrew mirrors correctly.
- **Do** check each change on a phone width in English and in Hebrew (`verify` skill).
- **Do** say "estimate" next to a Match Score.
- **Don't** put a Latin word, a colon and a number in one Hebrew line without checking the order on screen.
- **Don't** use red scores, countdowns or alarm copy to push an upgrade.
- **Don't** copy a screen from another product.
