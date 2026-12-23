# Usage sheet and ring design report

## Summary

The usage sheet has one header, a headline, the most-used account in full and every other account as a row under its product. Healthy limits are blue instead of grey. It follows the structure of the three reference images with Projects' own tokens. No screenshots were taken; see Verification.

## Changes

- **Header:** the overlay draws the title, refresh and about on phones and desktop. Header actions can be busy or pressed, and a popover with actions keeps its header while the body scrolls.
- **Content:** headline, "Most used", groups by product, "Other tools", then "Read 2 min ago · 9 of 10 accounts". Rows open in place, and more than one can be open.
- **Colour:** `usageToneName` maps the neutral tone to blue for the ring and every meter. An older reading keeps its tone at half opacity.
- **Counts:** `summary.counts` replaces `summary.providers`, which nothing else used.
- **Size:** the popover is 400 px wide and at most 70% of the window height, through two new tokens.
- **Gallery:** the overlays section shows the loading, failed, old, fleet and one-account sheets.

## Ring

- The number has 26 px inside the stroke. "100" at 11 px is about 19 px wide, so one, two and three digits fit without touching the arc. This is worked out, not measured.
- The provider mark covered part of the arc. It now sits outside the stroke, with about 1 px between them.
- **Phone top bar:** the present status slot already does what was asked. The ring's button is 40 px like the other buttons, centred in the same 44 px capsule, so nothing was changed there.
- **Desktop:** the ring and the timer are centred on the same line in `ds-float-strip`.

## Changed files

- `.changeset/usage-sheet-design.md`
- `sdk/src/usage-summary.test.ts`
- `sdk/src/usage-summary.ts`
- `src/app/dev/adaptive/_sections/overlays-section.tsx`
- `src/design-system/adaptive/overlay/overlay-parts.tsx`
- `src/design-system/adaptive/overlay/overlay.test.tsx`
- `src/design-system/adaptive/overlay/presentations/popover-presentation.tsx`
- `src/design-system/adaptive/overlay/types.ts`
- `src/design-system/theme/adaptive.css`
- `src/design-system/theme/tokens.css`
- `src/features/usage/gateway-usage-card.tsx`
- `src/features/usage/last-usage-summary.ts`
- `src/features/usage/usage-account-card.tsx`
- `src/features/usage/usage-account-row.tsx`
- `src/features/usage/usage-fixtures.ts`
- `src/features/usage/usage-limit-block.tsx`
- `src/features/usage/usage-ring.test.tsx`
- `src/features/usage/usage-ring.tsx`
- `src/features/usage/usage-sheet-body.tsx`
- `src/features/usage/usage-sheet.test.tsx`
- `src/features/usage/usage-sheet.tsx`
- `src/features/usage/usage-widget.test.tsx`
- `src/features/usage/usage-widget.tsx`
- `src/features/usage/used-meter.test.tsx`
- `src/features/usage/used-meter.tsx`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/usage-summary.test.ts` | 23 passed in 1 file |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm exec vitest run --config vitest.config.ts src/features/usage src/design-system/adaptive src/components/shell` | 389 passed in 55 files |
| `pnpm exec tsc --noEmit` | No errors |
| `pnpm exec eslint src/features/usage src/design-system/adaptive` | No errors |
| Screenshots at 390 px and 1280 px, dark and light | Not taken: this work was done without a browser |

As an extra, `pnpm test:web` was started on this branch and stopped after ten minutes, before it finished. The failures up to then were in 13 test files that this work does not touch, and the same 13 files fail on the integration branch too. They are outside the Briefs' commands and are not fixed here:

- `src/app/(app)/board/page.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx`
- `src/app/(app)/projects/[projectId]/gantt/page.test.tsx`
- `src/app/(app)/projects/[projectId]/time/page.test.tsx`
- `src/app/(app)/settings/_lib/settings-nav.test.ts`
- `src/app/(app)/time/approvals/page.test.tsx`
- `src/app/api/issues/[issueRef]/relations/route.test.ts`
- `src/components/ui/components/data-table.test.tsx`
- `src/design-system/data/data-table.test.tsx`
- `src/features/projects/components/issues-grid.test.tsx`
- `src/lib/clients/credential.test.ts`
- `src/lib/custom-modules/service-with-roles.test.ts`
- `src/lib/modules/catalog.test.ts`

## Deviations

- `UsedMeter` and `GatewayUsageCard` are shared with the Fleet usage page, so its healthy meters turn blue and its gateway rows get the new spacing. Its other meters keep their height.
- A limit block is a component of its own, `usage-limit-block.tsx`, shared by the account card and the gateway card.

## Known limitations

- Where the ring is alone in the phone capsule, the provider mark can reach slightly past the capsule's rounded corner. A reviewer should check this on a phone.
- The layout at 390 px and 1280 px, dark and light, has not been looked at in a browser.

## Follow-up actions

- Take the screenshots at 390 px and 1280 px in dark and light.
