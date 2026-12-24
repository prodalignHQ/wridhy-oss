---
name: "Wealth Ledger"
description: "Editorial wealth-tracking design system pairing authoritative serif headings, crisp geometric sans body copy, and Geist Mono tabular numerals on a calm Forest palette: ivory paper and deep green in light, green-black and soft sage in dark."
---

## Overview

Wealth Ledger is a calm, high-trust personal wealth management system designed for clarity and financial confidence. It pairs warm ivory and green-black surfaces with deep forest and soft sage actions, sand-toned neutrals, tactile card surfaces, and disciplined typographic hierarchy so balances, credit utilization, and account credentials scan effortlessly at a glance.

- **Style:** Modern Editorial Fintech — quiet, old-money private bank surfaces, crisp hairline borders, and tactile physical card metaphors for credit cards alongside structured ledger cards for savings accounts.
- **Audience:** Individuals tracking personal savings, salary accounts, and credit cards in INR across Indian banking institutions.
- **Emotional Tone:** Composed, transparent, and trustworthy — never flashy, never cluttered.

## Colors

**Forest.** Ivory paper (`#F6F3EA`) with deep forest ink and actions (`#17352A`) in light; green-black (`#0F1612`) with soft sage actions (`#93C4A6`) in dark. Sand-toned neutrals carry the surfaces, and colour is saved for meaning: money in, money out, status and who paid. Nothing is neon, and nothing is pure black on pure white.

The tokens live in `apps/web/app/globals.css`; use the token (`bg-card`, `text-muted-foreground`, `var(--viz-1)`), never the hex. The landing site keeps its own copy in `apps/landing/app/globals.css`.

```yaml
colors:
  icici-crimson: "#9A2526"
  on-icici-crimson: "#FFFFFF"
  card-obsidian: "#16241D"
  on-card-obsidian: "#F8FAFC"
  card-ruby: "#5C1B2A"
  on-card-ruby: "#FFF5F7"
  brand-mark: "#17352A"
  light:
    background: "#F6F3EA"
    foreground: "#17352A"
    surface-container-lowest: "#FFFDF8"
    surface-container-low: "#FAF8F1"
    surface-container: "#EFEBDF"
    surface-container-high: "#E8E3D4"
    surface-container-highest: "#DDD7C5"
    card: "#FCFAF4"
    popover: "#FFFDF8"
    sidebar: "#EFEBDF"
    primary: "#17352A"
    on-primary: "#F6F3EA"
    primary-container: "#2F6B4F"
    on-primary-container: "#EEF7F1"
    secondary: "#E8E3D4"
    on-secondary: "#17352A"
    muted: "#EFEBDF"
    muted-foreground: "#4F5F55"
    border: "#DDD7C5"
    input: "#7D877B"
    outline: "#6E786C"
    ring: "#1F5C42"
    error: "#A3302A"
    on-error: "#FFFFFF"
    error-container: "#F9E0DB"
    on-error-container: "#7C201A"
    success: "#2A6449"
    on-success: "#FFFFFF"
    success-container: "#E0EEE5"
    on-success-container: "#1B4633"
  dark:
    background: "#0F1612"
    foreground: "#ECE8DA"
    surface-container-lowest: "#0B110E"
    surface-container-low: "#141D18"
    surface-container: "#1D2821"
    surface-container-high: "#233027"
    surface-container-highest: "#2B3A30"
    card: "#18221C"
    popover: "#1D2821"
    sidebar: "#0B110E"
    primary: "#93C4A6"
    on-primary: "#0F1612"
    primary-container: "#21402F"
    on-primary-container: "#D5EBDD"
    secondary: "#233027"
    on-secondary: "#ECE8DA"
    muted: "#1D2821"
    muted-foreground: "#A3B0A6"
    border: "#2B3A30"
    input: "#637566"
    outline: "#7A8C7D"
    ring: "#93C4A6"
    error: "#F0A299"
    on-error: "#450D09"
    error-container: "#7C201A"
    on-error-container: "#FBDDD8"
    success: "#8CCAA6"
    on-success: "#0F1612"
    success-container: "#1E3A2B"
    on-success-container: "#CBE8D6"
```

### Tailwind hues

`emerald`, `amber`, `rose`, `sky`, `indigo`, `blue`, `violet`, `purple`, `stone` and `zinc` are redefined in `@theme` to sit inside the palette, so `text-rose-700` is a brick red, not the Tailwind default. Each follows one lightness ramp, which makes one rule work for every hue:

| Use | Light | Dark |
|---|---|---|
| Coloured text and icons | `700` | `400` (`text-rose-700 dark:text-rose-400`) |
| Solid fill under white text | `600` | `600` |
| Tint behind coloured text | `500/10` | `500/10` |

Never set text in `300` to `600`, and never fade text with an opacity modifier (`text-muted-foreground/60`). Surfaces that stay light in both themes, such as the printed invoice, take no `dark:` classes and add `on-paper` so people's colours stay readable.

### Data colours

Charts use `--viz-1` to `--viz-6` in that fixed order. The order was checked for colour-blind separation between neighbouring series in both themes, so add series from the start of the list and do not shuffle it. A seventh series folds into "Other" (`--viz-other`).

| Token | Light | Dark | Fixed meaning |
|---|---|---|---|
| `viz-1` | `#2E7D55` | `#3F9A6D` | Income |
| `viz-2` | `#4A6DB0` | `#5B83D4` | |
| `viz-3` | `#B4503A` | `#CF6248` | |
| `viz-4` | `#00919C` | `#009FB0` | |
| `viz-5` | `#B9801F` | `#B98A1C` | Spending |
| `viz-6` | `#94589A` | `#B065B6` | |
| `viz-other` | `#7D877B` | `#7A8C7D` | Everything else, or no colour set |

- **Household members** are stored as a hue name. Turn it into a colour with `ownerColor()` (`apps/web/lib/owner-color.ts`), never by using the name as a CSS colour.
- **Category colours** are each household's own data. The swatches offered in the pickers follow the palette; colours already stored are left as chosen.
- **The logo badge** is flat: an ivory (`#F6F3EA`) mark on forest green (`#17352A`), the same in light and dark. Bank brand colours are likewise left alone.

## Accessibility

The bar is WCAG 2.1 AA in both themes.

- **Contrast:** text 4.5:1; input borders and focus rings 3:1. `border` is decoration only, so anything a person must find to use it takes `input` or `ring`.
- **Colour is never the only signal.** Amounts carry a sign, changes an arrow, chart series a legend, and the liabilities line is dashed.
- **Every control has a name.** An icon-only button, switch or select takes an `aria-label` that says what it acts on (`Delete HDFC Savings`). A `title` alone is not enough.
- **Keyboard:** focus is always visible (`ring`), and a region that scrolls sideways is focusable and named.
- **Motion** stops for people who ask for less of it (`prefers-reduced-motion`).

## Typography

A three-font editorial system: **Caladea** brings classic financial authority to page titles and card names; **Mulish** delivers clean legibility for UI labels and metadata; **Geist Mono** ensures masked account numbers, balances, and currency codes align with precision.

- **Fonts load** through `next/font` in each app's root layout, with the variable classes on `<html>` so the root `font-family` can resolve them.
- **Caladea is for words only:** `h1`, `h2`, card titles, dialog titles and account names. It ships in 400 and 700, so headings are always 700. It has no `₹` glyph, so amounts are never set in it.
- **Every figure** (amounts, account numbers, dates in tables, percentages) uses Geist Mono with `tabular-nums`.
- **11px (`label-xs`, `text-2xs`) is the floor.** Use it only for badges, chart ticks and dense table metadata.
- **PDF exports** embed the same three families.

```yaml
typography:
  display-lg:
    fontFamily: "Caladea"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Caladea"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Caladea"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Caladea"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Mulish"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Mulish"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Mulish"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Mulish"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Mulish"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-xs:
    fontFamily: "Mulish"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-lg:
    fontFamily: "Geist Mono"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.5px
  mono-md:
    fontFamily: "Geist Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.5px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.4px
```

## Layout & Spacing

A **Fixed-Max-Width Grid** (1280px max width) centered on desktop with generous 32px horizontal page margins, collapsing smoothly to a single-column fluid grid on smaller viewports. All spacing adheres to a 4px/8px grid step.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on **tonal surface layering and crisp low-contrast outlines** rather than heavy drop shadows. The neutral page canvas (`surface`) hosts elevated summary tiles and account cards (`surface-container-lowest` in light mode, `surface-container-low` in dark mode) framed by subtle 1px `outline-variant` borders. Physical credit card previews use rich dark surfaces (`card-obsidian`, `card-ruby`) to create immediate visual contrast against ledger cards.

## Shapes

Cards and containers use a composed, slightly softened architectural radius (`16px` for account cards and card faces, `10px` for action buttons and bank badges, `9999px` for status pills and filter chips).

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Interactions are crisp and immediate. Buttons and filter tabs transition background and border colors within 120ms, while hover elevation on account cards uses a subtle `transform` lift without layout shifts. Nothing loops or draws attention to itself, and `prefers-reduced-motion` turns movement off.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Copy is direct, calm, and scannable. Headings use title case; helper text and badges use sentence case. Financial figures always display in `INR` (or `₹`) with Indian numbering commas (e.g., `₹4,82,500`) and `tabular-nums`. Action labels begin with clear verbs (`Add Account`, `Mask Numbers`, `Reveal Numbers`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
