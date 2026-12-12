---
name: "Wealth Ledger"
description: "Editorial wealth-tracking design system pairing authoritative serif headings, crisp geometric sans body copy, and Geist Mono tabular numerals across neutral cool-gray light and charcoal dark surfaces."
---

## Overview

Wealth Ledger is a calm, high-trust personal wealth management system designed for clarity and financial confidence. It pairs clean neutral cool-gray and charcoal surfaces with deep midnight navy and soft periwinkle actions, tactile card surfaces, and disciplined typographic hierarchy so balances, credit utilization, and account credentials scan effortlessly at a glance.

- **Style:** Modern Editorial Fintech — neutral architectural surfaces, crisp hairline borders, and tactile physical card metaphors for credit cards alongside structured ledger cards for savings accounts.
- **Audience:** Individuals tracking personal savings, salary accounts, and credit cards in INR across Indian banking institutions.
- **Emotional Tone:** Composed, transparent, and trustworthy — never flashy, never cluttered.

## Colors

The palette pairs a deep midnight navy primary (`#051635`) on a neutral cool-gray light ground (`#F4F5F7`) with pure white card surfaces, and a soft periwinkle primary (`#B7C6EE`) on a calm charcoal dark ground (`#121316`) with layered slate-charcoal containers. Semantic status colors communicate credential sync (`success`) and alert states (`error`) without decorative noise.

```yaml
colors:
  success: "#236B4E"
  on-success: "#FFFFFF"
  success-container: "#E3F2EB"
  on-success-container: "#164A35"
  icici-crimson: "#9A2526"
  on-icici-crimson: "#FFFFFF"
  card-obsidian: "#1A1E29"
  on-card-obsidian: "#F8FAFC"
  card-ruby: "#5C1B2A"
  on-card-ruby: "#FFF5F7"
  light:
    primary: "#051635"
    on-primary: "#FFFFFF"
    primary-container: "#1C2B4B"
    on-primary-container: "#D9E2FF"
    secondary: "#4B5563"
    on-secondary: "#FFFFFF"
    secondary-container: "#E5E7EB"
    on-secondary-container: "#1F2937"
    tertiary: "#374151"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#D1D5DB"
    on-tertiary-container: "#111827"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F4F5F7"
    on-background: "#1A1B1E"
    surface: "#F4F5F7"
    surface-dim: "#E5E7EB"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F9FAFB"
    surface-container: "#EDEFF2"
    surface-container-high: "#E4E7EC"
    surface-container-highest: "#D8DCE3"
    on-surface: "#1A1B1E"
    surface-variant: "#E1E2EB"
    on-surface-variant: "#45464E"
    outline: "#75777F"
    outline-variant: "#D0D5DD"
    inverse-surface: "#1F2127"
    inverse-on-surface: "#F1F3F5"
    inverse-primary: "#B7C6EE"
  dark:
    primary: "#B7C6EE"
    on-primary: "#121A2E"
    primary-container: "#1C2B4B"
    on-primary-container: "#D9E2FF"
    secondary: "#C4C9D4"
    on-secondary: "#1A1D24"
    secondary-container: "#2B303A"
    on-secondary-container: "#E2E6EE"
    tertiary: "#D1D5DB"
    on-tertiary: "#1A1D24"
    tertiary-container: "#2B2F38"
    on-tertiary-container: "#E5E7EB"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#121316"
    on-background: "#F1F3F5"
    surface: "#121316"
    surface-dim: "#0E0F11"
    surface-bright: "#272A31"
    surface-container-lowest: "#0E0F11"
    surface-container-low: "#181A1E"
    surface-container: "#1F2127"
    surface-container-high: "#272A31"
    surface-container-highest: "#30343D"
    on-surface: "#F1F3F5"
    surface-variant: "#272A31"
    on-surface-variant: "#A1A7B3"
    outline: "#6E7582"
    outline-variant: "#2E323B"
    inverse-surface: "#F1F3F5"
    inverse-on-surface: "#181A1E"
    inverse-primary: "#4F5E81"
```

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

Interactions are crisp and immediate. Buttons and filter tabs transition background and border colors within 120ms, while hover elevation on account cards uses a subtle `transform` lift without layout shifts.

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
