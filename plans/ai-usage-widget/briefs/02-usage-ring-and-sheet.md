# Build the usage ring and sheet components

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 2 · Worker: Codex Sol medium (else Gemini Neon high)

## Objective

Build `UsageRing` and `UsageSheet` in `src/features/usage/` from the Phase 1 `UsageSummary`. Stop when both render from fixtures with tests passing; they are not yet placed in the shell (Phase 3).

## Where you work

Branch `feat/ai-usage-ring`, after Phase 1 is committed. Do not commit. Look at `plans/ai-usage-widget/research/reference/*.png` and read the plan's "Multi-provider design" section and decisions D01, D03, D04, D05 and D06.

## Facts you need

- Meter: `UsedMeter` in `src/features/fleet/account-card.tsx:103` (`role="meter"`, class `ds-meter`). Move it to `src/features/usage/used-meter.tsx` and import it back into `account-card.tsx`; one copy only.
- Phone sheet: `BottomSheet`, `BottomSheetContent`, `BottomSheetTitle` from `src/components/shell/bottom-sheet.tsx`.
- Desktop popover: `src/design-system/overlays/popover.tsx`; header popover pattern to copy: `src/features/time/ui/timer-popover.tsx`.
- Icons: `AiBrandIcon` (`iconKey`, `name`, `size`) and `HarnessMark` in `src/ai/branding/react/ai-brand-icon.tsx`; provider icon keys are `providers/<key>` in `sdk/src/shared/ai-branding/identity.ts`.
- Phone detection: follow how `src/components/shell/mobile-dock.tsx` decides phone layout; do not add a new media-query hook if one exists.

## Target

1. `usage-ring.tsx` — `UsageRing({ summary, size = 32, onOpen })`: a `<button>` with an SVG ring (stroke 3, track `--color-border`, arc coloured by tone: neutral `--color-fg-muted`, warning amber token, negative danger token; use the tokens `ds-meter` already uses). The number centred in tabular figures; a 12 px provider `AiBrandIcon` at bottom-right on a background disc. `null` percent → dashed track and "–". `aria-label` = `summary.ring.label`. Respect `prefers-reduced-motion` (arc animates only otherwise).
2. `usage-sheet-body.tsx` — the shared content: header row "Usage" with refresh and info icon buttons; headline sentence; provider chips (each with a 14 px mini ring) plus "All", filtering accounts in local state; account blocks (logo, name, plan; each limit as title, `NN% used`, meter, then a muted line "Resets 6:00 PM · runs out 4:32 PM"); model-scoped limits indented; unavailable accounts as one muted line each; footer "Read N min ago" and link "All usage" to `/fleet/usage`. Info button shows a short note: readings come from connected machines every five minutes; percentages are what the provider reports.
3. `usage-sheet.tsx` — `UsageSheet({ summary, open, onOpenChange, onRefresh, refreshing })`: `BottomSheet` on phones (half height by default, draggable to full, matching reference 02 and 03), popover 360 px wide anchored to the ring on desktop, both rendering `UsageSheetBody`.
4. `use-usage-summary.ts` — client hook fetching `/api/usage/summary?tz=<viewer zone>` with the existing live polling helper used by `src/features/fleet/fleet-data.ts` (`LiveSnapshotRequest`), every 60 s while the tab is visible; returns `{ summary, refresh, refreshing, error }`. A 401/403 returns `summary: null` so callers render nothing.
5. `usage-fixtures.ts` — summaries for: no accounts, all fresh at 40%, Claude 85% on track, Codex 92% running out, one exhausted, one signed-out account.

## Tests

`src/features/usage/usage-ring.test.tsx` and `usage-sheet.test.tsx` with Testing Library: ring shows the number, colour class per tone, dash when null, accessible label; sheet lists accounts in order, chip filter, unavailable line, refresh calls `onRefresh`, "All usage" link. Run only these files and `src/features/fleet/*.test.tsx` touched by the meter move.

## Do not

- Place the ring in the shell or Home (Phase 3).
- Copy Anthropic colours or artwork (D06).
