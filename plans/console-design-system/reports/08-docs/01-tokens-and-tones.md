---
unitKey: "module:./design-system/tokens-and-tones"
kind: "module"
project: "PROJ"
title: "Design system tokens and tones"
sidebarLabel: "Tokens and tones"
summary: "Runtime colour, typography, spacing, surface and tone tokens for the 876 Projects interface, mirrored from Console's apps theme."
confidence: "observed"
sources:
  - path: "src/design-system/theme/tokens.css"
  - path: "src/design-system/theme/tokens.json"
  - path: "src/design-system/theme/theme.css"
  - path: "src/design-system/theme/bridge.css"
  - path: "src/design-system/theme/components.css"
  - path: "src/design-system/theme/phone.css"
  - path: "src/design-system/theme/sidebar.css"
  - path: "src/design-system/theme/theme-tokens.test.ts"
  - path: "src/design-system/theme/no-raw-colours.test.ts"
  - path: "src/design-system/primitives/tone.ts"
  - path: "src/app/globals.css"
  - path: "src/app/layout.tsx"
  - path: "src/app/(app)/design/page.tsx"
fields:
  sidebarLabel: "Tokens and tones"
  purpose: "Defines the visual tokens, seven-tone colour system, typography scale, responsive geometry and CSS recipes shared by every screen in 876 Projects. Every component reads --console-* variables mapped to Tailwind v4 utilities so light mode, dark mode and desktop or phone sizing update consistently without raw colour values."
  entryPoints:
    - "src/design-system/theme/tokens.css"
    - "src/design-system/theme/tokens.json"
    - "src/design-system/theme/theme.css"
    - "src/design-system/theme/bridge.css"
    - "src/design-system/theme/components.css"
    - "src/design-system/theme/phone.css"
    - "src/design-system/theme/sidebar.css"
    - "src/design-system/primitives/tone.ts"
    - "src/app/globals.css"
    - "src/app/(app)/design/page.tsx"
  dependencies:
    - "Tailwind CSS v4 (@theme inline in src/design-system/theme/theme.css)"
    - "Inter web font loaded via next/font/google as --font-inter in src/app/layout.tsx"
    - "src/lib/utils.ts cn() tailwind-merge font-size group for display, title, stat, heading, body, small and caption"
  exports:
    - "--console-* runtime CSS custom properties (surfaces, lines, text, actions, seven tones, semantic aliases, hatch, insight gradient, elevation, shape, typography, controls, layout and phone dock)"
    - "Tailwind v4 utilities (bg-frame, bg-panel, bg-raised, bg-filled, bg-track, text-fg*, border-line*, bg-action, bg-accent-solid, tone utilities, text-display..caption, rounded-*, shadow-*)"
    - "Component recipes (.ds-hatch, .ds-meter, .ds-meter-marker, .ds-insight, .ds-nav-item, .ds-nav-group-label, .ds-table, .ds-table-wrap, .ds-card, .ds-status, .ds-segmented, .ds-segment)"
    - "TONES, TONE_ALIASES, CHART_TONES, resolveTone, chartTone, Tone, ToneAlias, ToneName from src/design-system/primitives/tone.ts"
  invariants:
    - "tokens.css and tokens.json match for every light, desktop and dark token value, enforced by src/design-system/theme/theme-tokens.test.ts"
    - "Dark mode surfaces lift monotonically in lightness from --console-frame (#111214) to --console-card (#18191c) to --console-raised (#212327) to --console-secondary (#26282c)"
    - "No raw Tailwind palette classes, dark: colour overrides, inline hex values, legacy 876-* page classes or orange colour classes appear in scanned source files, enforced by src/design-system/theme/no-raw-colours.test.ts"
    - "The 876 apps theme never mixes with the 876 Identity theme (no identity green or gold and no orange warning tone; warnings map to amber)"
    - "Hatch stripes (.ds-hatch) represent estimates, waiting states and unfinished spans only, and .ds-insight appears at most once per page for a computed insight"
---

## Responsibility

`src/design-system/theme/` and `src/design-system/primitives/tone.ts` own every runtime visual token and reusable CSS recipe in 876 Projects. The layer is a file-for-file copy of Console's apps theme (`apps/console/src/design-system/theme/`).

Use these tokens whenever you build or style any surface, control, badge, chart, table or navigation element in Projects. Inspect live swatches, tones, type sizes, radii, shadows and component specimens at `/design` (`src/app/(app)/design/page.tsx`), which reads directly from `src/design-system/theme/tokens.json` so the gallery cannot drift from CSS.

### Import order in `src/app/globals.css`

`src/app/globals.css` imports the theme files in a fixed order after `@/components/ui/styles.css` and `@/components/ui/876.css` so Console values take precedence over shared defaults:

1. `src/design-system/theme/tokens.css` — `--console-*` light, desktop (`@media (min-width: 48rem)`) and `.dark` values.
2. `src/design-system/theme/theme.css` — Tailwind v4 `@theme inline` utility bindings.
3. `src/design-system/theme/bridge.css` — maps shared `--background`, `--card`, `--876-*` and non-`[data-console-ds]` slots onto `--console-*` so shared screens follow light and dark modes.
4. `src/design-system/theme/components.css` — `@layer components` recipes for tones, `.ds-hatch`, `.ds-meter`, `.ds-insight`, `.ds-nav-item`, `.ds-table`, `.ds-card`, `.ds-status` and `.ds-segmented`.
5. `src/design-system/theme/phone.css` — phone dock, round back button, collapsing title bar, floating capsule, filter chip row, inset grouped list dividers and `.ds-mrow` / plain `Table` phone collapse rules.
6. `src/design-system/theme/sidebar.css` — unlayered desktop (`min-width: 48rem`) sidebar row calibration.

## Public surface

### Surface hierarchy (`frame < card < raised`)

Every screen sits on three ordered planes that step lighter in both light and dark modes:

| Surface | CSS variable | Tailwind utility | When to use |
| --- | --- | --- | --- |
| Frame | `--console-frame` | `bg-frame` | App canvas behind sidebar and page column |
| Card | `--console-card` | `bg-panel` | Cards, panels, grouped lists and tiles |
| Raised | `--console-raised` | `bg-raised` | Inputs, active segments, hovered table rows, popovers and dialogs |
| Secondary | `--console-secondary` | `bg-filled` | Secondary buttons, segmented tracks, phone search inputs and chips |
| Track | `--console-track` | `bg-track` | Empty progress, meter and timeline tracks |

Hairlines use `--console-divider` (`border-divider`), `--console-border` (`border-line`) and `--console-border-strong` (`border-line-strong`). Text uses four steps: `text-fg`, `text-fg-body`, `text-fg-muted` (4.5:1 on card) and `text-fg-faint` (placeholders, axis ticks and disabled labels only).

### Actions and the single accent

- **Primary action (`bg-action` / `text-action-fg`)**: charcoal in light mode and near-white in dark mode. Primary buttons and active sidebar items stay neutral rather than coloured.
- **Accent (`bg-accent-solid`, `text-accent-fg`, `bg-accent-soft`, `border-accent-line`, `--console-focus`)**: blue is the single accent for focus rings, switches, checkboxes, selection states, links and the active phone dock tab.

### Seven fixed tones and semantic aliases

`src/design-system/primitives/tone.ts` defines `TONES` and `TONE_ALIASES`. Each tone provides five steps in both light and dark modes: solid (`--console-<tone>`), text (`-fg`), tinted fill (`-soft`), tinted border (`-line`) and chart/hatch tint (`-tint`), plus white `--console-on-tone` for glyphs on solid fills.

| Tone | Semantic alias | Tailwind semantic utilities | Meaning |
| --- | --- | --- | --- |
| `blue` | `info` | `bg-data`, `text-data-fg`, `bg-data-soft` | Data series, selection, running activity |
| `violet` | — | `bg-violet`, `text-violet-fg`, `bg-violet-soft` | Categorical series and destination tiles |
| `pink` | `negative` | `bg-bad`, `text-bad-fg`, `bg-bad-soft` | Below target, failures, destructive hover, current-time marker |
| `green` | `positive` | `bg-good`, `text-good-fg`, `bg-good-soft` | On target, completed, healthy state |
| `amber` | `warning` | `bg-warn`, `text-warn-fg`, `bg-warn-soft` | At risk, waiting, notices (never orange) |
| `teal` | — | `bg-teal`, `text-teal-fg`, `bg-teal-soft` | Categorical series and destination tiles |
| `slate` | `neutral` | `bg-slate`, `text-slate-fg`, `bg-slate-soft` | Neutral status, muted indicators and fallback tone |

Exact light and dark palette values from `src/design-system/theme/tokens.css`:

```css
/* Light (:root) -> Dark (.dark) */
--console-frame:     #eef0f2; /* dark: #111214 */
--console-card:      #fbfbfc; /* dark: #18191c */
--console-raised:    #ffffff; /* dark: #212327 */
--console-secondary: #e7e9ec; /* dark: #26282c */
--console-track:     #e4e6ea; /* dark: #2b2d31 */
--console-primary:   #1f2226; /* dark: #f1f2f4 */
--console-accent:    #255cea; /* dark: #5b8cff */

--console-blue:      #255cea; /* dark: #5b8cff */
--console-violet:    #7c5cf0; /* dark: #9a82ff */
--console-pink:      #df1881; /* dark: #f0479e */
--console-green:     #22a845; /* dark: #3fcf63 */
--console-amber:     #d99a06; /* dark: #f0b429 */
--console-teal:      #0e9f9a; /* dark: #2cc4bd */
--console-slate:     #7b818b; /* dark: #8a909a */
```

Toned components write `data-tone="<tone|alias>"` so `components.css` binds `--tone`, `--tone-fg`, `--tone-soft`, `--tone-line` and `--tone-tint` locally without inheriting a parent card's tone. Categorical charts cycle through `CHART_TONES` (`blue`, `violet`, `teal`, `green`, `amber`, `pink`, `slate`) via `chartTone(index)`.

### Typography, controls and responsive `48rem` switch

Desktop tokens activate at `@media (min-width: 48rem)` (`md` in Tailwind), matching `html { font-size: 15px }` in `src/app/globals.css`. Phone uses system sans (`-apple-system`, `SF Pro Text`) with bold `30px` titles (`text-title`) and `19px` bold headings (`text-heading`); desktop switches to `Inter` (`--font-inter`) with `32px` light titles (`400`), `16px` medium headings (`500`), `14px` body (`text-body`), `13px` small (`text-small`) and `12px` caption (`text-caption`). Control heights tighten on desktop (`--console-control`: `40px` phone to `34px` desktop; `-sm`: `32px` to `28px`; `-xs`: `26px` to `24px`; `-lg`: `48px` to `40px`).

### Signature recipes

- **`.ds-hatch` & `.ds-meter`**: 135-degree 2px stripes (`--console-hatch-stroke: 2px`, `--console-hatch-step: 4px`) reserved for estimates, waiting windows and unfinished bars; `data-tone="estimate"` paints light blue tint and `data-tone="neutral"` paints neutral grey stripes. `.ds-meter` draws a 10px pill track (tinted by `[data-tone]`) with optional `.ds-meter-marker` target ticks.
- **`.ds-insight` (`InsightCard`)**: navy-to-blue radial/linear gradient with white text. Limit to at most one per page and only for a computed insight.
- **`.ds-status` (`Badge`)**: tinted pill (`variant="pill"`), compact dot (`variant="dot"`), outlined dot pill (`variant="outline"`) or link badge (`variant="link"`).
- **`.ds-table` & `.ds-table-wrap`**: quiet headers, painted 1px bottom dividers that inset cleanly from edges, tabular figures, lifted white hover tiles (`--console-raised`) and `data-density="compact"` (`42px` vs `56px` rows).

## Dependencies

- `src/app/layout.tsx` loads `Inter` via `next/font/google` with variable `--font-inter`, read by `--console-font-sans` at `min-width: 48rem`.
- `src/lib/utils.ts` registers `display`, `title`, `stat`, `heading`, `body`, `small` and `caption` in its `tailwind-merge` font-size group so `cn()` never drops a text-size utility when combined with a text-colour class.
- `src/design-system/theme/bridge.css` adapts non-`[data-console-ds]` shared components (`@/components/ui/*`) onto `--console-*` without editing shared files. Projects components read `--console-*` utilities directly rather than bridge variables.

## Invariants

Two automated Vitest suites in `src/design-system/theme/` enforce the token rules across the entire repository:

- **`src/design-system/theme/theme-tokens.test.ts`**: verifies every `--console-*` light, desktop (`48rem`) and `.dark` declaration in `tokens.css` matches `tokens.json`, checks that dark surfaces lift monotonically (`frame < card < raised < secondary`), locks the exact apps palette hex values, verifies all five tone steps in light and dark mode, and asserts `--console-warning` maps to `var(--console-amber)`.
- **`src/design-system/theme/no-raw-colours.test.ts`**: scans all non-test `.ts` and `.tsx` files under `src/` (excluding `components/ui/logos/` third-party SVG brand logos and Next.js image routes) and fails on raw Tailwind palette colours (`text-emerald-600`, `bg-sky-500`), `dark:` colour overrides, inline hex strings in `className` or `style`, retired `876-*` page classes (`876-card`, `876-page-title`, `876-header-row`) and any `*-orange` class.

```bash
pnpm test:web src/design-system/theme
```
