# Detect each account's plan in the daemon

Issue: PROJ-701 · Plan: Fleet account plans, machines and installed tools, Phase 1 · Worker: Gemini Neon high

## Objective

The daemon sends a normalized plan label for every Claude, Codex and Antigravity account, read only from non-secret metadata (D01).

Where you work: main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. The tree is shared with other workers: never run `git checkout/switch/stash/reset/clean/commit`, and change only the files this Brief names (plus their tests). Read `plans/fleet-account-plans/plan.md` and its decisions first.

## Current code

- `cli/src/daemon/account-profile.ts` `readAccountProfile`: for Claude reads `oauthAccount.subscriptionType` (never present). Codex and agy return no plan.
- `cli/src/daemon/accounts.ts:1256-1278`: calls `readAccountProfile` only when `options.readSignInFiles`, and sends `planLabel: account.planLabel ?? route.planLabel`.
- `cli/src/daemon/usage-readers.ts:59-71` `RateLimitsPayload.plan_type` is parsed in `readCodexRollout` but not returned.
- Antigravity tier: grep `free\|pro` in `cli/src/daemon/usage-agy-buckets.ts` and `quota-parsers.ts` for where the tier is read.

## Target

New `cli/src/daemon/plan-label.ts`:

```ts
export type DetectedPlan = { label: string; source: 'claude-profile' | 'codex-rollout' | 'agy-quota' }
export function normalizeClaudePlan(input: { organizationType?: unknown; rateLimitTier?: unknown }): string | null
export function normalizeCodexPlan(planType: unknown): string | null
export function normalizeAgyTier(tier: unknown): string | null
```

| Input | Label |
| --- | --- |
| Claude organizationType `claude_pro` | `pro` |
| `claude_max` with tier containing `20x`, or `claude_ultra` | `ultra` |
| `claude_max` otherwise (incl. tier `5x`) | `max` |
| `claude_team`, `claude_enterprise`, `claude_free` | `team`, `enterprise`, `free` |
| Codex `plus`, `pro`, `pro_200`/`pro200`, `pro_500`, `pro_100`, `go`, `business`/`team`, `free` | `plus`, `pro`, `pro-200`, `pro-500`, `pro-100`, `go`, `business`, `free` |
| agy `free`/`pro`/`ultra` (case-insensitive) | same, lower case |
| anything else | `null` (unknown values are never forwarded) |

- `readAccountProfile` for Claude: use `normalizeClaudePlan({ organizationType: account.organizationType, rateLimitTier: account.organizationRateLimitTier })`.
- `readCodexRollout` returns `planType: string | null` from the last `rate_limits`; the usage collector passes it to the account sync so Codex accounts get `planLabel`.
- Agy accounts get the tier from the quota reader as `planLabel`.
- Plan detection runs on every sync whether or not `readSignInFiles` is set (it reads no names). Email still follows `readSignInFiles`.
- An owner-set `account.planLabel` in accounts.json still wins.

## Tests

`plan-label.test.ts` covering every row of the table; `account-profile` test with a fixture `.claude.json` (organizationType `claude_pro` → `pro`); a `readCodexRollout` test returning `planType: 'plus'`.

## Do not

Open `.credentials.json`, `auth.json` or any token file. Send raw unknown strings.

## Done when

`cd cli && pnpm vitest run src/daemon` passes.
