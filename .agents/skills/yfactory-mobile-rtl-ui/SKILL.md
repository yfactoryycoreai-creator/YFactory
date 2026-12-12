---
name: yfactory-mobile-rtl-ui
description: Mobile-first responsive, RTL/LTR multilingual, and clean UI standards for artifacts/yfactory. Use whenever creating, editing, or reviewing pages, components, layouts, navigation, modals, or styles in artifacts/yfactory.
---

# YFactory Mobile-First & RTL/LTR UI Rules

All UI work under `artifacts/yfactory` must be mobile-first, work seamlessly across Arabic (RTL), French (LTR), and English (LTR), and present a crisp, functional interface free of generic AI clichés.

## 1. Zero Horizontal Overflow (360px–430px Viewports)

- Design and test layouts at **360px**, **390px**, and **430px** widths first, then scale up with responsive breakpoints (`sm:`, `md:`, `lg:`).
- Prevent horizontal scrollbars on the page root and inside cards, drawers, dialogs, and chat bubbles:
  - Always apply `min-w-0` on flex/grid children that contain text, inputs, or code blocks.
  - Wrap long URLs, model IDs, and tokens using `break-words` / `break-all` or `truncate` where appropriate.
  - Contain wide tables and `<pre>` code blocks inside their own `overflow-x-auto max-w-full` scroll container rather than letting them push the viewport width.
  - Avoid fixed pixel widths (`w-[500px]`) on mobile; prefer `w-full max-w-*`.
  - Wrap multi-button toolbars with `flex-wrap` or collapse secondary actions into a menu/sheet on narrow screens.

## 2. Full RTL & LTR Support (Arabic / French / English)

- Support all three locales (`ar`, `fr`, `en`) through `i18next` / `react-i18next`. Never hardcode user-facing copy in components.
- Use CSS **logical properties** instead of physical left/right utilities:
  - Spacing: `ms-*`, `me-*`, `ps-*`, `pe-*` (not `ml-*`, `mr-*`, `pl-*`, `pr-*`).
  - Alignment & positioning: `text-start`, `text-end`, `start-*`, `end-*`, `border-s`, `border-e`, `rounded-s-*`, `rounded-e-*`.
- Mirror directional icons (chevrons, arrows, back/forward, send) in RTL using `rtl:rotate-180` or `rtl:-scale-x-100`.
- Keep technical identifiers (API keys, URLs, model IDs, JSON, code blocks) readable with `dir="ltr"` and `text-start` where needed so punctuation does not scramble in Arabic UI.
- Verify drawers, popovers, and sheets open from the logical edge and never clip off-screen in `dir="rtl"`.

## 3. Touch-Friendly Tap Targets (>= 40px)

- Every interactive control (buttons, icon buttons, tabs, close buttons, menu triggers, toggles, list items) must have a minimum tap target of **40px × 40px** (`min-h-10 min-w-10` or `h-10` with adequate horizontal padding).
- Maintain at least `gap-2` (8px) between adjacent interactive controls on mobile to prevent accidental taps.
- Ensure inputs use at least `text-base` (16px) on mobile to prevent unwanted iOS Safari auto-zoom on focus.

## 4. Clean, Intentional UI (No Generic AI Clichés)

- Prioritize clarity, density control, and visual hierarchy over decorative fluff.
- **Avoid generic AI styling clichés:**
  - No gratuitous purple/magenta/neon gradients or glowing borders on every card.
  - No decorative sparkle (`Sparkles`) icons slapped onto headings or standard actions unless specifically representing an AI generation trigger.
  - No fake vanity metric cards, empty "AI magic" hero banners, or verbose marketing copy inside workspace screens.
  - No excessive glassmorphism, stacked drop shadows, or distracting animations that hurt readability or mobile performance.
- Follow existing Radix UI + Tailwind tokens and theme variables in `artifacts/yfactory` for consistent light/dark contrast.

## Verification Checklist

- [ ] No horizontal overflow (`scrollWidth <= clientWidth`) at 360px, 390px, and 430px.
- [ ] All strings localized for `ar`, `fr`, and `en`; logical CSS classes used for RTL parity.
- [ ] Interactive controls meet `>= 40px` tap target sizing with comfortable mobile spacing.
- [ ] Visual presentation is clean, restrained, and free of generic AI clichés.
