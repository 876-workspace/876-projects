# Recently completed card with count, rollups and scope chips

Plan: Home recently completed feed of closed issues across the organization, Phase 2. Depends on Phase 1.

## Objective

The Home Recently completed card shows the 24-hour count, up to five rows of closed issues and rolled-up groups with who closed them, and Everyone, My projects and Mine chips.

## Scope

Edit `src/features/home/` (replace `RecentWork` and `RecentWorkFooter` in `home-dashboard.tsx`, remove `recent-work-description.ts` if unused), `src/app/(app)/_components/home-data.tsx`, a new web API route for the card under `src/app/api/` following the `src/app/api/agent-sessions/route.ts` pattern, their tests and the report file.

## Requirements

1. Count line under the section title: "{total} closed in the last 24 hours · {agents} by agents". When `total` is 0: "Nothing closed in the last 24 hours".
2. Rows, newest first, at most five, keeping today's card spacing and the two-line title clamp:
   - Issue row: check icon, issue title (links to the issue), issue key, project, actor mark, relative time.
   - Group row: "{actor} closed {n} issues in {project}", relative time of the newest close, and a disclosure that expands in place to the issue titles, each linking to its issue. Keyboard and screen-reader operable (`aria-expanded`).
   - Actor mark: person avatar with the name as label, or the model mark with the harness mark (reuse `ModelName` and `HarnessMark` as the current footer does). No actor: no mark.
3. Chips: Everyone, My projects, Mine, in the section header row. The selected chip is in the URL (`?completed=`). Changing it refetches only this card through the new API route and keeps the old rows visible with a loading state until the response arrives. On error, keep the old rows and show the existing negative `Callout`.
4. See all links to the Issues list filtered to completed states and sorted by close time (Phase 3). Until Phase 3 merges, link to the Issues list filtered to completed states.
5. Empty state when there are no rows in the scope: "No closed issues yet" with the existing `Empty` parts.
6. Remove the execution-specific UI (changed-path counts, report links) from this card.

## Constraints

Use the existing design-system parts (`Section`, `SectionHeader`, `Card`, `Empty`, `Callout`) and tokens. A row fits in about three lines at 390 px wide.

## Verification

Update `home-dashboard.test.tsx` for the count line, issue row, group row expand and collapse, chip change, empty state and error state. Run `pnpm vitest run src/features/home` and the new route's test. Include a 390 px screenshot in the report, or describe the row markup if the dev server is not running.

## Out of scope

API changes beyond consuming Phase 1, the Agents card, digests.

## Deliverables

The code above and `plans/home-recently-completed-feed/reports/02-recently-completed-card-with-count-rollups-and-scope-chips.md`.
