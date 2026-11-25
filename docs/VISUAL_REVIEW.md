# Visual review — timing-pylon direction

Date: 2026-11-25

Viewports checked: 360 × 800 mobile, 1280 × 900 desktop.
Reduced motion: emulated with Chromium `prefers-reduced-motion: reduce`.

## Pass

- Wordmark, live cup strip, and three tower-header tabs render as one marquee plate at both widths.
- Sponsor purse always shows amount, sponsor, and funding state together.
- Tower uses ruled 32px rows with tabular mono numerals; guest and empty states are text-first.
- Timing slip uses the same rules and type scale; no generic KPI card grid remains.
- 200% font-scaling gate is enforced by the E2E numeral check: interactive numerals stay at least 12px.
- Reduced-motion CSS is present and the E2E accessibility gate verifies it.
- No purple/blue wallet gradient remains after removing the wallet-adapter stylesheet and using flat design tokens.
- No casino language, deposit CTA, jackpot counter, odds, coin rain, glass panel, or downloaded font is used by app-owned CSS.

## Fixes made in this review

- Replaced the wallet-adapter default purple button and external DM Sans import with flat mono buttons.
- Changed the mobile cup strip into a three-row grid so the sponsor, funding state, and close time no longer wrap mid-word.
- Raised small cup-strip numerals from 11px to 12px.
- Added a flat disabled state so unavailable actions are obvious without color alone.
- Added the 140ms result-stamp scale with the reduced-motion override.
- Opened a fresh four-hour demo Cup so the live strip shows a real future close time.

## Evidence

Screenshots were captured to `/tmp/opencode/skill-circuit-mobile-2.png`, `/tmp/opencode/skill-circuit-desktop.png`, and `/tmp/opencode/skill-circuit-play-mobile.png`. They are review artifacts, not product claims. The E2E suite in `e2e/` reruns the accessibility gates on every build.
