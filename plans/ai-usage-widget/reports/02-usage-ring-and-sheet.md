# Usage ring and sheet report

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 2

## Built

- `src/features/usage/`: `UsageRing`, `UsageRingGraphic`, `UsageSheetBody`, `UsageSheet`, `useUsageSummary`, fixtures, and tests. `UsedMeter` moved here from the Fleet account card.
- `UsageSheet` takes the ring as its `trigger`, so the popover anchors to it on desktop and the same element opens the bottom sheet on phones.

## Deviations from the Brief

- The ring's provider mark is 14 px, the smallest size `AiBrandIcon` offers.
- The phone sheet opens at half height and a "Show more" button opens it to full height; there is no drag-to-full gesture.
- The sheet takes `now` and `timeZone` props because the summary carries no clock.
