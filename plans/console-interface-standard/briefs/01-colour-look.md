# Console colours, sidebar and table look

Issue: PROJ-1295 · Plan: Console interface standard in Projects, Phase 1 · Report: `reports/01-colour-look.md`

## Objective

Projects shows the colours, sidebar, cards and tables that Console shows by default. Follow D01 and D09.

## Check first

- `src/design-system/theme/tokens.css` still has `--console-frame: #eef0f2` and `--console-accent: #255cea` in the light block.
- Console `components/shell/look-settings.ts` has `DEFAULT_LOOK` with `look: 'mist'`, `cards: 'tint'`, `rail: 'glass'`, `tableHead: 'caps'`, `tableLines: 'zebra'`, `tableHover: 'tint'`, `surface: 'floating'`, `icons: 'color'` and `vars: { body: 12.5 }`. Every other key is `default`.

## Scope

- `src/design-system/theme/tokens.css`, `tokens.json`, `components.css`, `sidebar.css`, `bridge.css`
- `src/components/shell/sidebar.tsx`, `nav-icons.tsx`, `src/design-system/navigation/destination-icon.tsx`
- `src/app/layout.tsx` (theme colour only), `src/app/manifest.ts`
- `src/lib/personalization/theme-colors.ts`, only if a new token must follow a personal accent

## Requirements

### 1. Light colours

Replace the light values in `tokens.css` and `tokens.json`. Copy them from the `mist` block of Console `theme/looks.css`:

| Token | New value |
| --- | --- |
| `--console-frame` | `#f3f5fa` |
| `--console-card`, `--console-raised` | `#ffffff` |
| `--console-secondary`, `-hover` | `#eaedf5`, `#e1e5f0` |
| `--console-track` | `#e5e9f2` |
| `--console-hover` | `rgb(30 41 90 / 0.04)` |
| `--console-divider`, `--console-border`, `--console-border-strong` | `rgb(30 41 90 / 0.06)`, `/ 0.1`, `/ 0.16` |
| `--console-fg`, `-body`, `-muted`, `-faint` | `#0e1325`, `#3b4259`, `#5f6782`, `#8890a8` |
| `--console-primary`, `-hover` | `#151a2e`, `#262c45` |
| `--console-accent`, `-hover`, `-fg` | `#4f46e5`, `#4338ca`, `#4338ca` |
| `--console-accent-soft`, `-line` | `#eef0ff`, `#d4d8fe` |
| `--console-focus` | `rgb(79 70 229 / 0.4)` |
| `--console-slate-soft` | `#f0f2f8` |
| `--console-shadow-card` | `0 1px 2px rgb(30 41 90 / 0.05), 0 4px 14px rgb(30 41 90 / 0.05)` |

Then apply the `data-console-cards='tint'` rule from the same file. It is set on `body` after the colours, so work out the final card value and write that value into the token.

### 2. Text sizes

`lookState` turns `body: 12.5` into body 12.5px, small 11.5px and caption 10.5px. Set those three tokens and keep the scale:

```css
--console-text-body: calc(12.5px * var(--projects-font-scale, 1));
--console-text-small: calc(11.5px * var(--projects-font-scale, 1));
--console-text-caption: calc(10.5px * var(--projects-font-scale, 1));
```

Check how Console limits these to desktop. Phones keep their present sizes, and phone inputs stay at 16px or more.

### 3. Sidebar

Take the rules for these selectors and write them without the attribute part, inside the same media queries:

- `data-console-surface='floating'` on the sidebar (about lines 345 to 372)
- `data-console-rail='glass'` (line 273)
- `data-console-icons='color'` (lines 504 to 545), with the colours each destination uses

Give each Projects destination an icon colour in `nav-icons.tsx`, following Console `components/shell/nav-icons.tsx`. Use tone tokens, not hex values. Custom modules without a colour use the neutral tone.

Delete the calibration in `sidebar.css` that the new rules replace. Keep the collapsed rail working.

### 4. Tables

Write these into `.ds-table` in `components.css`, from `looks.css` lines 624 to 655: small-capital headers, striped body rows with rounded row ends, and the tinted hover. Remove the present hover "lift" for tables. Keep selected-row, focus and pinned-cell backgrounds visible on both stripe colours. A pinned cell must be opaque.

### 5. Browser chrome

Set the light `themeColor` in `src/app/layout.tsx` and the manifest's background to the new frame colour.

## Out of scope

Dark colours, the Look panel, table behaviour, navigation order.

## Verification

- `grep -rn "data-console-look" src` returns nothing
- The token tests under `src/design-system/theme`
- Body text on the card and on both stripe colours has contrast of at least 4.5:1; muted text too. Put the measured figures in the report
- A custom personal theme still changes the accent, and Extra large text still scales. Check both in the browser
- Screenshots: `/dev/adaptive`, `/design`, sidebar expanded and collapsed, beside Console `/dev/adaptive`
