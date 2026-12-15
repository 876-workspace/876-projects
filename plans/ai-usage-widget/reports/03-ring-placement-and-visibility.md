# Ring placement and visibility report

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 3

## Built

- `UsageControl` (ring plus sheet) in the shell: in the desktop header row beside the timer, and fixed left of the actions capsule on phones. One instance, so one poll.
- Visibility: `usageRingVisible` needs the Fleet navigation entry (`delivery.view` and the agents feature) and the new personal preference; `UsageControl` renders nothing without a summary or without accounts, and a dashed ring with a dash when no reading is fresh.
- Personal setting "AI usage ring in the header" (`usageRing`, default on) on Keyboard and comments settings.
- "AI usage" dashboard tile (`ai-usage`, organization scope) in the insight catalog, rendering `UsageSheetBody` inline. It is opt-in, so it is not in any default layout.
- Tests: `usage-control.test.tsx`, `usage-widget.test.tsx`, interaction route test, insights catalog test.

## Deviations from the Brief

- The preference is `usageRing` inside the existing personal interaction controls (already read by the shell) rather than a new `usageRing.show` catalog key; stored records without it read as on.
- The Home widget is a dashboard catalog tile; Home itself has no widget layout. It reads its own summary through `useUsageSummary`.
- No links from Home or My Work to the usage dashboard exist on main, so none were replaced.
- Not screenshotted at 390 px and 1280 px; the phone offset left of the capsule (`98px`) is a layout estimate for the orchestrator to check.
