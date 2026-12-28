---
version: alpha
name: Night hunt
description: The look of Monster Hunter Now Helper. A dark teal night, a paintball-pink signal and the green of a full health bar.
colors:
  night: "#10313C"
  night-deep: "#0C2731"
  raised: "#1A4451"
  raised-high: "#235664"
  line: "#2F6170"
  field-line: "#6D9EA9"
  text: "#E8F3F1"
  text-quiet: "#A9C7C9"
  paintball: "#FF86B3"
  health: "#6FE0A0"
  health-dim: "#33806A"
  amber: "#F2C265"
  amber-dim: "#80703F"
  danger: "#FF9D8A"
  paper: "#FFFFFF"
  ink: "#10313C"
typography:
  answer:
    fontFamily: Saira Semi Condensed
    fontSize: 64px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: -0.02em
  title:
    fontFamily: Saira Semi Condensed
    fontSize: 26px
    fontWeight: 600
    lineHeight: 1.15
  row:
    fontFamily: Saira Semi Condensed
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: Saira Semi Condensed
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: Saira Semi Condensed
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: 10px
  md: 14px
  lg: 24px
  full: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 20px
  xl: 32px
components:
  tab-current:
    textColor: "{colors.paintball}"
  handle:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: 56px
---

# Night hunt

Chosen by Zed on 2026-12-28. The tokens live in `assets/site.css` under `:root`; change them there and here together, and only when Zed asks.

## Overview

A hunter opens this on a phone, between two hunts, with one question. Each page opens on its answer, already filled in from good defaults. Everything else is one tap away, behind a labelled row or in a sheet that slides up.

The one bold thing is the health vessel on the timer: the screen is the health bar, and you drag the level. Everything around it stays quiet.

## Colors

- **Night** is the page, **raised** a thing on it. Two layers only, with no shadows and no gradients.
- **Paintball** means "you are here" or "this is the current choice", and the health that is not enough to hunt. One pink thing per group.
- **Health green** means ready, or worth it. **Amber** means it depends.
- Colour never carries a meaning alone. A verdict has an icon and a text for screen readers too.

## Typography

Saira Semi Condensed, self-hosted, in 400, 600 and 700. Japanese falls back to the phone's own font. Numbers are tabular. Sentence case everywhere, no capitals for labels, nothing under 14 px. Between the sizes above, 15, 18, 20, 24, 30 and 42 px are for numbers and names that need a step of their own.

## Layout

One column, 20 px at the sides, at most 760 px wide. On a phone the three pages are tabs at the bottom, under the thumb, and settings sit at the top right. From 800 px the tabs move into the top bar.

## Motion

- Curves and times are tokens: `--ease-out`, `--ease-in-out`, `--ease-drawer`. Feedback takes 160 ms, a reveal 240 ms, a sheet 400 ms.
- Motion only answers an action: a press, a row that opens, a level that moves, a sheet, a change of page. Nothing plays by itself on load.
- While a finger drags, the level follows it with no easing.
- With `prefers-reduced-motion`, movement goes and short fades stay.

## Components

- **Row**: icon, name, then the value or a caret. At least 48 px high.
- **Sheet**: a `<dialog class="sheet">`, opened by a button with `data-sheet="id"`. For settings, codes and exact numbers.
- **Segmented choice**: radio buttons drawn as one bar, for two to four choices. More choices use a select.
- **Icons**: `assets/icons/icons.svg`, one colour, 24 px. Never emoji or text characters.

## Do and don't

- Do hide sources, methods and rare options. Don't hide that a number is an estimate, or that a price may be old.
- Don't put a card in a card, a small label above a heading, or a coloured bar on one side of a box.
- Don't add a second accent colour or a second typeface.
