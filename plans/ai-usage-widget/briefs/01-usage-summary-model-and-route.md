# Build the usage summary model and route

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 1 · Worker: Codex Sol medium (else Gemini Neon high)

## Objective

Add a pure SDK function that turns fleet accounts into one compact usage summary, and a web route that returns it. Stop when the function and route exist with passing tests; no UI.

## Where you work

Branch `feat/ai-usage-ring`. Do not commit; the orchestrator reviews and commits. Read `plans/ai-usage-widget/plan.md` and decisions D01, D02 and D04 first.

## Facts you need (checked 2026-12-14 on main f53314f07)

- `sdk/src/machines.ts` `fleetAccountSchema`: `accountRef`, `label`, `displayName?`, `providerKey`, `plan?` (`name`, `key`), `planLabel?`, `windows: UsageLimitReading[]`, `history?` (`bucket`, `windowKind`, `scopeModel`, `points: [time, percent|null][]`), `stale`, `readiness?`.
- `sdk/src/usage-ledger.ts`: `UsageLimitReading` (line 78) has `windowKind`, `windowMinutes`, `scopeModel`, `usedPercent`, `state` (`available` | `exhausted`), `provenance`, `resetsAt`, `observedAt`, `cleared?`. `usageWindowStatus(reading, now)` gives `fresh` | `stale` | `unreadable`; `USAGE_FRESH_SECONDS` is 15 minutes.
- `sdk/src/fleet-readiness.ts:87` `forecastExhaustAt(reading, points, now)` returns a time or null.
- `src/features/fleet/usage-model.ts`: `usedTone` (line ~70) and `limitTitle` (private). Move `usedTone` into the new SDK module and re-export it from `usage-model.ts` callers by updating imports; do not keep two copies.
- Existing route to copy: `src/app/api/delivery/fleet/route.ts` (auth with `requireApiAccess({ module: 'delivery', permission: 'delivery.view', feature: AGENTS_FLAG })`, then `projects.delivery.fleet.retrieve(orgId, …)`).

## Target shape

New file `sdk/src/usage-summary.ts`, exported from the contracts entry the web app already imports (`@876/projects/contracts`):

```ts
export type UsageTone = 'neutral' | 'warning' | 'negative'

export type UsageSummaryLimit = {
  key: string                // `${accountRef}:${bucket}:${windowKind}:${scopeModel ?? '-'}`
  title: string              // 'Current session' for anthropic five_hour, else '5-hour', 'Weekly', 'Daily', or the model name + window
  scopeModel: string | null
  usedPercent: number | null // exhausted => 100
  tone: UsageTone
  resetsAt: number | null
  runsOutAt: number | null   // forecastExhaustAt, only when earlier than resetsAt
  status: 'fresh' | 'stale' | 'unreadable'
}

export type UsageSummaryAccount = {
  accountRef: string
  name: string               // displayName ?? label
  providerKey: string
  harnessKey: string | null  // installs[0]?.harnessKey
  planName: string | null    // plan?.name ?? planLabel ?? null
  worstPercent: number | null
  limits: UsageSummaryLimit[] // account-wide first (5-hour, then weekly, then others), then model-scoped by title
  unavailable: { reason: string } | null // signed out, no reading, not read lately — from readiness/provenance
}

export type UsageSummary = {
  ring: { percent: number | null; tone: UsageTone; providerKey: string | null; accountRef: string | null; label: string }
  headline: string
  providers: { providerKey: string; worstPercent: number | null; tone: UsageTone }[]
  accounts: UsageSummaryAccount[] // readable first, by worstPercent desc; unavailable last
  newestReadingAt: number | null
}

export function summarizeUsage(accounts: readonly FleetAccount[], now: number, timeZone?: string): UsageSummary
```

## Behaviour

| Situation | ring.percent | ring.tone | headline |
| --- | --- | --- | --- |
| No accounts | null | neutral | "No AI accounts connected." |
| Accounts but no fresh reading | null | neutral | "No recent usage readings." |
| Worst 40%, no forecast before reset | 40 | neutral | "On track. All accounts should reach their resets." |
| Worst 85% Claude 5-hour, reset 18:00, on pace | 85 | warning | "On track. Claude should reach its 6:00 PM reset with room to spare." |
| Worst 92% Codex, runsOutAt 25 min from now | 92 | negative | "Codex runs out in about 25 min at this pace." plus " Claude and Gemini are on track." when others are fresh |
| A limit exhausted | 100 | negative | "Codex limit reached. Resets in 3 h." |

- Only fresh, non-cleared, account-wide readings drive `ring` and `worstPercent` (D01). Stale readings still appear in `limits` with `status: 'stale'`.
- Provider display names come from `sdk/src/shared/ai-branding/identity.ts` provider list; fall back to `providerKey`.
- Times in the headline use `timeZone` (default UTC) with `Intl.DateTimeFormat` short time; days beyond today use the weekday ("Wed 3:00 AM"), matching `formatWhen` in `src/features/fleet/fleet-time.ts` (reuse it if it can move to the SDK without React imports; otherwise copy its rules exactly and note it).
- `ring.label` is the accessible label: "Usage: Codex 5-hour limit 92% used" or "Usage: no recent readings".

## Route

`src/app/api/usage/summary/route.ts`: same auth as the fleet route; retrieve fleet status; return `{ data: summarizeUsage(result.data.accounts, now, timeZone) }` where `timeZone` comes from an optional `tz` query parameter validated with `Intl.supportedValuesOf('timeZone')`. Errors map through `projectsErrorStatus` like the fleet route. `Cache-Control: no-store`.

## Tests

- `sdk/src/usage-summary.test.ts`: every row of the behaviour table; ordering of accounts and limits; exhausted counts as 100; stale readings excluded from the ring; Anthropic five-hour titled "Current session".
- `src/app/api/usage/summary/route.test.ts`: copy the fleet route test setup; 403 without access, 200 with a summary, 422 for a bad `tz`.
- Run only these files and `src/features/fleet/usage-model.test.ts`.

## Do not

- Change `fleetAccountSchema`, readers, or the fleet route.
- Add UI.
