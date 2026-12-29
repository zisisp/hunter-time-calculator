---
version: alpha
name: Snow and Volcano
description: The look of Monster Hunter Now Helper. One design in two sets of colors, light (Snow) and dark (Volcano).
colors:
  ground: "#2C211E"
  ground-deep: "#211816"
  raised: "#443430"
  raised-high: "#59453F"
  line: "#665049"
  field-line: "#A48D84"
  text: "#F8EFEA"
  text-quiet: "#D3BEB5"
  accent: "#FF7A45"
  low: "#FF7A45"
  health: "#B5DD6B"
  health-dim: "#64803A"
  amber: "#F9CB62"
  amber-dim: "#87703A"
  danger: "#FF9AAA"
  paper: "#FFFFFF"
  ink: "#2C1810"
  snow:
    ground: "#FBF4EA"
    ground-deep: "#F1E6D5"
    raised: "#FFFFFF"
    raised-high: "#F3EADC"
    line: "#DCCFB6"
    field-line: "#8A7A68"
    text: "#3A2D25"
    text-quiet: "#6A5B4F"
    accent: "#1C6E7A"
    low: "#B9472F"
    health: "#317237"
    health-dim: "#A9CFA4"
    amber: "#8A5A00"
    amber-dim: "#E8C882"
    danger: "#A93226"
    paper: "#3A2D25"
    ink: "#FFFFFF"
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
    textColor: "{colors.accent}"
  handle:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: 56px
---

# Snow and Volcano

Zed chose the design on 2026-12-28 and these colors on 2026-12-29. The tokens live in `assets/site.css`, Volcano under `:root` and Snow under `:root[data-theme='snow']`; change them there and here together, and only when Zed asks.

## Overview

A hunter opens this on a phone, between two hunts, with one question. Each page opens on its answer, already filled in from good defaults. Everything else is one tap away, behind a labelled row or in a sheet that slides up.

The one bold thing is the health vessel on the timer: the screen is the health bar, and you drag the level. Everything around it stays quiet.

## Colors

Two sets with the same roles. **Volcano** is the dark one: warm ash and lava orange. **Snow** is the light one and follows the equipment screens of the game, which Zed sent as the reference: cream, dark brown, teal and brick. Only the colors come from the game, never its artwork. A new visitor gets the one that fits their device, and the settings sheet changes it.

- **Ground** is the page, **raised** a thing on it. Two layers only, with no shadows and no gradients.
- **Accent**, orange in Volcano and teal in Snow, means "you are here" or "this is the current choice".
- **Low**, orange in Volcano and brick in Snow, is only the health that is not enough to hunt.
- **Health green** means ready, or worth it. **Amber** means it depends.
- **Paper** and **ink** are the strongest contrast pair: the handle and the price line. Ink is also the text on accent, low and health.
- Colour never carries a meaning alone. A verdict has an icon and a text for screen readers too.
- No purple or berry: Zed does not like it.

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
- Don't write a colour outside the tokens, or add a second accent colour or a second typeface.
