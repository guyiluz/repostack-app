---
version: alpha
name: repostack-default
description: "A calm, readable tool for a team: light grey page (#f6f7f9), white cards with a hairline border, near-black text (#1a1d23) and one blue accent (#1f5fd1) kept for actions, links and focus. Dark mode swaps to a deep slate page with a softer blue. System fonts, generous spacing, small radii, almost no shadow. Content first: lists, forms and numbers, no hero sections or decoration."

colors:
  bg: "#f6f7f9"
  surface: "#ffffff"
  text: "#1a1d23"
  muted: "#555d6b"
  border: "#d5d9e0"
  field-border: "#808795"
  accent: "#1f5fd1"
  accent-hover: "#174bab"
  on-accent: "#ffffff"
  danger: "#b42318"
  on-danger: "#ffffff"
  success: "#146c2e"
  warning: "#8a5300"
  tint: "rgb(31 95 209 / 0.1)"
  focus: "#1f5fd1"
  skeleton: "#e4e7ec"

dark-colors:
  bg: "#111318"
  surface: "#1b1e25"
  text: "#e8eaef"
  muted: "#a7aebb"
  border: "#353a45"
  field-border: "#6b7280"
  accent: "#8ab4ff"
  accent-hover: "#a9c7ff"
  on-accent: "#0b1220"
  danger: "#ff8f85"
  on-danger: "#1f0705"
  success: "#6fd58e"
  warning: "#f5c060"
  tint: "rgb(138 180 255 / 0.14)"
  focus: "#8ab4ff"
  skeleton: "#2a2f39"

typography:
  font: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
  step--1: 0.875rem
  step-0: 1rem
  step-1: 1.25rem
  step-2: 1.5rem
  step-3: 2rem

rounded:
  sm: 0.25rem
  md: 0.5rem

spacing:
  "1": 0.25rem
  "2": 0.5rem
  "3": 0.75rem
  "4": 1rem
  "5": 1.5rem
  "6": 2.5rem
---

# RepoStack default look

This file is the look of the app. `app/style.css` implements it: every
key under `colors` is the CSS variable of the same name (`accent` is
`--accent`), `dark-colors` are the same variables in dark mode,
`rounded.md` and `rounded.sm` are `--radius` and `--radius-small`, and
`spacing` and `typography` are `--space-*`, `--font`, `--mono` and
`--step-*`.

To give the app another look, follow "Pick a look" in
`.agents/design.md`. It replaces this file and the variables together.

## Overview

A team tool people open many times a day. It should feel quiet and
quick: one column of content on a phone, a centered column or a grid of
cards on a laptop. Color marks what you can do (accent) and what went
wrong (danger), and nothing else.

## Colors

- `bg` is the page, `surface` the cards and fields on it.
- `text` for content, `muted` for secondary lines, dates and help text.
- `accent` only for primary buttons, links, the focus ring and selected
  states. One primary button per screen.
- `danger` for destructive buttons and errors, `success` and `warning`
  for badges and messages.
- Every text color has at least 4.5:1 contrast with what is behind it,
  and field borders 3:1, in both themes.

## Typography

System fonts only: no web font to load, and the app looks native on
every device. Sizes come from the `step` scale. Headings use weight
600, body text 400, line height 1.5.

## Layout

- A readable column (`--column`, 40rem) for forms and lists, a wider
  area (`--wide`, 72rem) for tables and card grids.
- Space between elements comes from the `spacing` scale, never ad hoc
  pixel values.
- Mobile first: everything works at 375px wide; grids collapse to one
  column.

## Shapes and depth

Small radii (`sm` for badges and fields, `md` for cards and buttons). A
hairline `border` separates cards from the page; the shadow is barely
there.

## Components

Buttons (primary, secondary, danger, busy), fields with visible labels
and help or error text under them, cards, lists with actions on each
row, tables, badges, empty states, loading skeletons, the status line
and the sign-in panel. Their classes are listed in `.agents/design.md`,
"What `style.css` gives you".

## Do and don't

- Do keep one accent color and one primary action per screen.
- Do show loading, empty, error and read-only states.
- Don't add gradients, hero images or decorative illustrations.
- Don't use color alone to carry meaning; pair it with text or an icon.
