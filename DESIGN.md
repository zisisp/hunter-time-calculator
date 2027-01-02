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
  rarity-1: "#93ABAB"
  rarity-2: "#48B955"
  rarity-3: "#4B8ACA"
  rarity-4: "#C36BE2"
  rarity-5: "#F0B83A"
  rarity-6: "#FD6B6B"
  on-rarity: "#2C1810"
  rarity-1-text: "#93ABAB"
  rarity-2-text: "#48B955"
  rarity-3-text: "#6BA3DC"
  rarity-4-text: "#CB7EE8"
  rarity-5-text: "#F0B83A"
  rarity-6-text: "#FD7B7B"
  snow:
    ground: "#FBF6F0"
    ground-deep: "#F4ECDD"
    raised: "#FFFFFF"
    raised-high: "#EFE6D6"
    line: "#D6CBB2"
    field-line: "#7D766F"
    text: "#3B2F23"
    text-quiet: "#6B6158"
    accent: "#287A85"
    low: "#C25E46"
    health: "#2B8042"
    health-dim: "#A5D6A0"
    amber: "#A66C00"
    amber-dim: "#F3C766"
    danger: "#B03D28"
    paper: "#3B2F23"
    ink: "#FFFFFF"
    rail: "#BCB196"
    parchment: "#F3E8C6"
    rarity-1-text: "#56706F"
    rarity-2-text: "#267A33"
    rarity-3-text: "#2F6BA8"
    rarity-4-text: "#9539B8"
    rarity-5-text: "#8A6200"
    rarity-6-text: "#C23333"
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

Two sets with the same roles. **Volcano** is the dark one: warm ash and lava orange. **Snow** is the light one and follows the equipment screens of the game, which Zed sent as the reference: cream, dark brown, teal and brick, measured from the screenshots. Teal, green and gold are a little darker than in the game where white or small text has to stay readable. Snow also draws its parts like the game: parchment at the top of the page, choices between double lines with the chosen one white, and outlined round buttons. Those rules are together at the end of `assets/site.css`. The game's artwork is never used. Every new visitor gets Snow, and the dark colors button at the end of the page changes it.

- **Ground** is the page, **raised** a thing on it. Two layers only, with no shadows and no gradients, but for the parchment of Snow.
- **Accent**, orange in Volcano and teal in Snow, means "you are here" or "this is the current choice".
- **Low**, orange in Volcano and brick in Snow, is only the health that is not enough to hunt.
- **Health green** means ready, or worth it. **Amber** is for a warning.
- **Paper** and **ink** are the strongest contrast pair: the handle and the price line. Ink is also the text on accent, low and health.
- Colour never carries a meaning alone. The value of an offer is a number on its tile, green from 1× up.
- **Rarity 1 to 6** are the game's own colours for its materials, and only for that: behind the icon of a material, and in the `-text` shade, which is readable on the page, on the words "Rarity 6" next to it. The words are always there. Rarity 7 and above would use the last colour.
- No purple or berry: Zed does not like it. Rarity 4 is the one exception, because it is purple in the game.

## Typography

Saira Semi Condensed, self-hosted, in 400, 600 and 700. Japanese falls back to the phone's own font. Numbers are tabular. Sentence case everywhere, no capitals for labels, nothing under 14 px. Between the sizes above, 15, 18, 20, 24, 30 and 42 px are for numbers and names that need a step of their own.

## Layout

One column, 20 px at the sides, at most 760 px wide. Best build is 1120 px wide from 1200 px, with the choices on the left and the builds on the right. On a phone the three pages are tabs at the bottom, under the thumb, and the language, currency and account buttons sit at the top right. From 800 px the tabs move into the top bar.

## Motion

- Curves and times are tokens: `--ease-out`, `--ease-in-out`, `--ease-drawer`. Feedback takes 160 ms, a reveal 240 ms, a sheet 400 ms.
- Motion only answers an action: a press, a row that opens, a level that moves, a sheet, a change of page. Nothing plays by itself on load.
- While a finger drags, the level follows it with no easing.
- With `prefers-reduced-motion`, movement goes and short fades stay.

## Components

- **Row**: icon, name, then the value or a caret. At least 48 px high.
- **Sheet**: a `<dialog class="sheet">`, opened by a button with `data-sheet="id"`. For the account, codes and exact numbers.
- **Segmented choice**: radio buttons drawn as one bar, for two to four choices. More choices use a dropdown.
- **Language**: one button on every page with the name of the other language, in that language. A third language would need a list instead.
- **Currency**: a button on every page with the symbol in use, which opens a small menu of the three. Zed wants it beside the language, also on pages without prices.
- **Dropdown**: always `combobox` from `assets/combobox.js`, never a `<select>`: a click shows the whole list with the current choice marked, and typing narrows it down. A list of numbers asks for the number keypad with `inputmode="numeric"`.
- **Back to top**: a round button at the bottom right. On a phone it stands in the tab bar, so that it never covers a price or a name. `assets/site.js` adds it to every page, and it is always visible.
- **Section menu**: a row of names under the title of a page with several sections, which stays at the top while the page scrolls. `assets/sections.js` fills `<nav id="sections">` from the headings and folded parts on the page, so a new section appears by itself; `data-menu` gives a long title a short name. A tap scrolls to the section and unfolds it.
- **Icons**: `assets/icons/icons.svg`, one colour, 24 px. Never emoji or text characters.

## Do and don't

- Do hide sources, methods and rare options. Don't hide that a number is an estimate, or that a price may be old.
- Don't put a card in a card, a small label above a heading, or a coloured bar on one side of a box.
- Don't write a colour outside the tokens, or add a second accent colour or a second typeface.
