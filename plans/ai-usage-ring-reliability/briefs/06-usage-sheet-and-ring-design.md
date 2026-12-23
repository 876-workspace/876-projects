# Usage sheet and ring design

Issue: PROJ-1179 · Report: `plans/ai-usage-ring-reliability/reports/06-usage-sheet-and-ring-design.md`

## Objective

The usage sheet reads like the Claude mobile usage sheet, works for ten accounts, and looks finished on phones and desktop. Follow D08.

Open the three images in `plans/ai-usage-widget/research/reference/` before writing any code. Copy their structure and proportion: one centred title, round controls either side, roomy rounded cards, a bold name with the share at the right, a thick rounded bar, a muted reset line. Use Projects tokens, icons and words, not Claude's colours or assets.

## Scope

- `src/features/usage/`: `usage-sheet.tsx`, `usage-sheet-body.tsx`, `usage-ring.tsx`, `used-meter.tsx`, `gateway-usage-card.tsx`, `usage-widget.tsx`, `usage-fixtures.ts` and tests. Split new pieces into `usage-account-card.tsx` and `usage-account-row.tsx`.
- `src/design-system/adaptive/overlay/`: `types.ts`, `overlay-parts.tsx`, `presentations/popover-presentation.tsx`
- `src/design-system/theme/adaptive.css` and `components.css`
- `src/app/dev/adaptive/_sections/overlays-section.tsx`

## Requirements

### 1. One header

The phone sheet already draws the grabber, ×, centred title and a capsule for `headerActions`. The usage sheet passes no actions, and its body draws a second title and its own buttons.

- Pass `headerActions` from `usage-sheet.tsx`: `refresh` ("Refresh usage") and `about` ("About usage readings").
- Delete `showHeader`, `inset`, `onRefresh` and the header markup from `UsageSheetBody`.
- Extend `OverlayHeaderAction` with `busy?: boolean` (spins the icon, stops with reduced motion, sets `aria-busy`, ignores presses) and `pressed?: boolean` (sets `aria-expanded`).
- `popover-presentation.tsx` ignores `headerActions`. Draw its title on the left and `OverlayHeaderCapsule` on the right in one row. Popovers without actions look the same as now; check the other `picker` overlays.
- About shows the existing explanation as a card at the top of the body.

### 2. Content order

```
 (×)            Usage             (⟳ | ⓘ)
┌──────────────────────────────────────────┐
│ On track. Claude 3 should reach its      │  headline card
│ Wednesday reset with room to spare.      │
└──────────────────────────────────────────┘
 Most used                                     muted section label
┌──────────────────────────────────────────┐
│ [logo] claude3              Claude Pro   │
│ Current session              85% used    │
│ ████████████████████████████░░░░░        │
│ Resets at 6:00 PM                        │
│ ──────────────────────────────────────── │
│ Weekly                       12% used    │
│ ████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░        │
│ Resets Wed 3:00 AM                       │
└──────────────────────────────────────────┘
 Claude
┌──────────────────────────────────────────┐
│ claude    Claude Pro      ▓▓▓░  42%   ›  │
│ claude2   Claude Pro      ▓▓░░  30%   ›  │
│ claude4   Not read lately                │
└──────────────────────────────────────────┘
 Gemini … Codex … DeepSeek … Other tools
 Read 2 min ago · 9 of 10 accounts          All usage
```

- **Most used**: the account in `ring.accountRef`. Leave the section out when that is `null`. The account is not repeated in its group.
- **Groups**: by `productName`. Order by the highest `worstPercent` in the group, groups with none last. Accounts inside: by `worstPercent`, then name. A group whose only account is shown above is left out.
- **Rows**: name, plan, a small meter and the percentage. The row is a button with `aria-expanded` that opens the account's limits in place; more than one can be open. Minimum height is the kit's touch target.
- **Unreadable**: stays in its group, muted, with the reason in place of the meter ("Signed out", "Paused", "No reading yet", "Not read lately"). When it still has old percentages, it opens to show them with their age.
- **Unlimited**: one group named "Other tools", each with "No usage limits". It does not open.
- **Gateway**: uses `GatewayUsageCard` as its open content, restyled to match. Its row shows the main percentage, or the balance when there is none.
- **Count**: "Read N ago · R of T accounts". T leaves out unlimited tools and paused accounts; R counts those with a fresh reading. Add `counts: { read: number; total: number }` to `FleetUsageSummary` and work it out in `summarizeUsage` and `settleUsageSummary`.
- **All usage**: shown when `allUsage` is true.
- **One account in total**: only the headline, the full card and the footer.

Delete `ProviderChip` and `summary.providers` if nothing else uses it; search first.

### 3. Colour

Meters are grey today, so a healthy limit looks disabled. The same three tones apply to the meter, ring and row:

| Share used | Tone | Token |
| --- | --- | --- |
| Below 70% | `neutral` | the kit's `info` blue |
| 70 to 90% | `warning` | amber |
| Above 90% or limit reached | `negative` | the kit's negative tone |
| Old reading | unchanged tone | muted with the kit's disabled opacity |

Map `neutral` to `data-tone="info"` in one function used by the ring and the meter. Do not change `usedTone`, which other pages use. The full card's bar is 10 px (the `.ds-meter` default), and the row's is 6 px. Never rely on colour alone: the percentage is always written.

### 4. Ring

- Keep the size, dashed and muted states from the previous phase. Blue, amber or negative arc.
- The number must fit at 100 without touching the arc. Check 1, 2 and 3 digits.
- Keep the provider mark, with a clean gap to the arc. If it covers part of the arc at 32 px, move it outside the stroke rather than shrinking the number.
- On phones, check that the ring lines up with the other top-bar controls and shares their touch height. PROJ-869 asked for this. Say in the report whether the present status slot already does it, and fix it if not.
- On desktop it lines up with the global timer in `ds-float-strip`.

### 5. Sizes

- Phone: detents stay `[0.62, 1]`. At 0.62 on a 390 × 844 screen, the headline and the whole most-used card are visible.
- Desktop: popover 400 px wide, at most 70% of the window height, body scrolls and header stays. Set the width through a token or an existing size option, not an arbitrary class.
- Home widget: same body, no header, no "Most used" label at compact size.

### 6. Gallery

Extend `USAGE_FIXTURES` with `fleet`: four Claude, four Gemini (one signed out), one Codex at 92%, one gateway, and OpenCode. Show loading, failed, old, fleet and one-account sheets in the overlays section of the dev gallery.

## Constraints

- Use the kit's cards, rows, type and spacing. `no-arbitrary-values.test.ts` must pass.
- Works in dark and light, with a keyboard and with reduced motion. Opening a row does not move focus.
- Names shorten with an ellipsis; the plan gives way before the name does.
- Do not add a chart, gradient, animation library or new icon set.
- Do not open a signed-in browser. For screenshots, use the repository's own test setup against the dev gallery if it runs in your environment. If it does not, say so in the report; the reviewer takes them.

## Out of scope

The Fleet usage page, and a fleet summary inside the sheet (PROJ-944).

## Verification

- `usage-sheet.test.tsx`: exactly one element with the text "Usage" as a title, on compact and on regular; refresh and about work from the header; busy state while refreshing.
- Body: `fleet` fixture gives the most-used card for Codex, group order, the signed-out account inside Gemini, "Other tools" last, and the count text.
- Rows: open and close by click, Enter and Space; an unlimited row is not a button.
- One account, no fresh reading, old reading, gateway without a percentage.
- Tone mapping at 69, 70, 90, 91 and 100.
- Overlay: popover with and without actions.
- `usage-widget.test.tsx`: no header.

```bash
pnpm --filter @876/projects exec vitest run src/usage-summary.test.ts
pnpm --filter @876/projects typecheck
pnpm exec vitest run --config vitest.config.ts src/features/usage src/design-system/adaptive src/components/shell
pnpm exec tsc --noEmit
pnpm exec eslint src/features/usage src/design-system/adaptive
```

## Deliverables

- The code and tests above
- The report, with screenshots at 390 px and 1280 px in dark and light if they could be taken, saved in `plans/ai-usage-ring-reliability/reports/screenshots/`
