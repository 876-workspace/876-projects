# Usage summary model and route report

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 1

## Built

- `sdk/src/usage-summary.ts`: `summarizeUsage` and the shared `usedTone`, exported from `@876/projects/contracts`.
- `GET /api/usage/summary` with the fleet route's access check and an optional validated `tz`.
- Tests: `sdk/src/usage-summary.test.ts`, `src/app/api/usage/summary/route.test.ts`.

## Deviations from the Brief

- `fleet-time.ts` and its test moved to `sdk/src/` so the SDK can format reset times; all importers now read it from `@876/projects/contracts`.
- Accounts carry an extra `productName` (Claude, Codex, Gemini from the harness, else the provider name) because the headline names products, not providers.
- A reading whose reset has passed counts as stale, so it never drives the ring.
- The summary types are `FleetUsageSummary`, `FleetUsageAccount` and `FleetUsageLimit`: `UsageSummary` already names the token usage summary in the same contracts entry.
