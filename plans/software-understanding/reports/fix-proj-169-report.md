# PROJ-169 Fix Report: Worker Launches Are Never Refused Because of Recorded Quota

## Outcome

Completed in `/root/wt/agent-tools-main` on branch `fix/proj-169-quota-hint` with no commits, pushes, or leftover worktrees. Typecheck, the full `cli/src/daemon` Vitest suite (71/71 files, 745 passed, 1 conditional live test skipped), ESLint on changed files, and `pnpm agent-tools:build` all pass.

## Work performed

1. Reviewed the orchestrator's uncommitted diff across `cli/src/daemon/` and checked `cd cli && npx tsc --noEmit -p .`, reproducing 4 mock-shape errors across `usage-preflight.test.ts` and `usage-preflight-command.test.ts`.
2. Verified the three target test files (`delegations.test.ts`, `__tests__/fleet-acceptance.usage.integration.test.ts`, `usage-preflight-command.test.ts`) on a clean `HEAD` worktree (`/tmp/proj169-base`, detached `75b16766`), confirmed all 3 passed on `HEAD` (43 passed, 1 skipped), and removed `/tmp/proj169-base`.
3. Reproduced the 9 working-tree failures before editing and separated genuine implementation bugs (6 hanging/looping tests) from tests asserting the superseded rule (3 acceptance tests).
4. Fixed the implementation bugs in `usage-ledger.ts`, `usage-preflight.ts`, and `delegations.ts`; fixed the `ProbeOutcome` mock shapes in `usage-preflight.test.ts` and `usage-preflight-command.test.ts`; added unit tests for 3-tier candidate ordering and superseded `usedPercent`; and updated U4, U4b, and U5 to verify the PROJ-169 rule while preserving their original intent.
5. Verified `tsc --noEmit`, `vitest run src/daemon --maxWorkers=1`, `eslint` on changed files, and `pnpm agent-tools:build`.

## Changes

- `cli/src/daemon/usage-ledger.ts`:
  - Filtered superseded exhausted rows out of `current` in `bucketStatus` so `tightest` and `newest` cannot inherit `usedPercent: 100` from an older exhaustion superseded by a newer `available` reading of the same window.
- `cli/src/daemon/usage-preflight.ts`:
  - Added optional `freshRefusals?: AgentRouteHealth[]` to `UsageStepDeps` for routes freshly refused by the harness itself during the current launch/retry.
  - Updated `evaluate` to refuse immediately on matching `freshRefusals`, and to let a newer `available` ledger reading supersede an older quota route suspension (`status.observedAt > suspension.record.observedAt`).
  - Replaced the single-`known` skip logic in `runUsageStep` with explicit stable tier ordering per the owner's rule: **known-available (0) → unknown (1) → recorded-exhausted (2) → auth-suspended / freshly-refused (3)**. Recorded-exhausted candidates passed over ahead of the chosen candidate are still named in the `chose` line without being probed, and `refused` retains original candidate order when all candidates fail live.
- `cli/src/daemon/delegations.ts`:
  - Added optional `freshRefusals?: AgentRouteHealth[]` to `StartDelegationOptions` and forwarded it to `usage` in `startDelegation`.
  - Built `routeRecord` unconditionally in `handleDelegationExit` (even when `startupEvidenceRecorded` was already set by `onStartupEvidence`) and accumulated `freshRefusals` into explicit-target startup refusal formatting, same-execution `startupRetry` calls, and post-startup fallback launches so a route that just failed with quota/auth on this execution is never re-launched in a loop.
- `cli/src/daemon/usage-preflight-command.test.ts`:
  - Fixed `ProbeOutcome` mock return shapes (`rows: []` for `available`; `normalizeLedgerRow(...)` + `evidence` for `exhausted`).
- `cli/src/daemon/usage-preflight.test.ts`:
  - Fixed `ProbeOutcome` mock return shapes (`evidence` for `exhausted`, `rows: []` for `available`).
  - Strengthened the superseded-window test to assert `state: 'available'` and `usedPercent: 5` (not `100`).
  - Added a PROJ-169 test verifying `unknown` is selected ahead of `recorded-exhausted` without probing the exhausted account, and falls back to live-checking `recorded-exhausted` if the `unknown` candidate gets a fresh live refusal.
- `cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts`:
  - Updated U4, U4b, and U5 to assert the PROJ-169 rule while keeping full coverage of pre-spawn refusal on fresh exhaustion and per-bucket isolation.
- Preserved the orchestrator's existing edits in `cli/src/daemon/usage-probe.ts` and `cli/src/daemon/preflight.test.ts`.

## How it works now

- **Recorded quota is strictly a candidate-ordering hint**: `runUsageStep` orders candidates stably as `known-available` → `unknown` → `recorded-exhausted` (with `auth`-suspended and same-launch `freshRefusals` last). Recorded exhaustion or quota-suspended routes never cause a launch refusal on their own.
- **Only fresh refusals stop a launch**: missing sign-in (`auth` suspension when `recoverAuth` fails, or auth failure from reader/probe), a live reader/probe exhaustion observed in the current check, or a route freshly refused by the harness itself during the current launch's startup retry / fallback (`freshRefusals`).
- **Newer window readings win**: in `bucketStatus`, a newer `available` reading of the same `windowKind` supersedes an older `exhausted` row for both state and `tightest` percentage; in `usage-preflight.ts`, a newer `available` reading also supersedes an older quota route suspension.

## Failing test breakdown

All 3 test files passed on clean `HEAD` (`75b16766`), proving every failure below was introduced by the PROJ-169 working-tree changes.

| Test | Caused by PROJ-169 change? | Root cause | What was changed |
| --- | --- | --- | --- |
| `delegations.test.ts`: `retries startup on the same execution without a terminal notice or consuming the fallback` | Yes (passed on `HEAD`) | After `fast` (`codex-a`) hit 429, `slow` (`codex-b`) was `unknown` (not `known-available`). `runUsageStep` evaluated `fast` first, got `unverified`, and looped on `fast` instead of trying `slow`. | Implemented 3-tier ordering (`known-available` → `unknown` → `recorded-exhausted`) in `runUsageStep` and propagated `freshRefusals` through `handleDelegationExit` startup retries. Test kept untouched. |
| `delegations.test.ts`: `watches a live quota line, suspends its scope once and retries before notifying the parent` | Yes (passed on `HEAD`) | Same missing `unknown`-before-`recorded-exhausted` ordering + `startupEvidenceRecorded` path during live-line startup retry caused `fast` to be re-launched instead of retrying on `slow`. | Same fix in `usage-preflight.ts` and `delegations.ts` (constructing `routeRecord` before `if (!delegation.startupEvidenceRecorded)` so `freshRefusals` applies on live-line exits too). Test kept untouched. |
| `delegations.test.ts`: `filters nothing when the preferences fetch fails` | Yes (passed on `HEAD`) | Same startup-retry failure after `fast` hit 429; `slow` (`gpt-5.1`) never started. | Same fix in `usage-preflight.ts` and `delegations.ts`. Test kept untouched. |
| `fleet-acceptance.usage.integration.test.ts`: `U1. a worker that hits its quota limit gets a quota notice with the reset within a minute and its route is suspended` | Yes (passed on `HEAD`) | Single-candidate launch (`fast` only). After `fast` exited with quota, `handleDelegationExit` triggered `startupRetry`, which evaluated `fast` again without refusing on the same-launch harness refusal, looping until timeout. | Passed `freshRefusals` from `handleDelegationExit` into `startDelegation` / `runUsageStep` so a route that just failed with quota on this execution is refused on retry and emits the terminal `876-ended: quota` notice. Test kept untouched. |
| `fleet-acceptance.usage.integration.test.ts`: `U2. a quota exit within 90 s with no explicit target retries on the next candidate in the same Execution` | Yes (passed on `HEAD`) | Same as `delegations.test.ts`: after `fast` hit quota, `unknown` candidate `slow` was not ordered ahead of `recorded-exhausted` `fast`. | Same fix in `usage-preflight.ts` and `delegations.ts`. Test kept untouched. |
| `fleet-acceptance.usage.integration.test.ts`: `U3. Codex "try again at Nov 15th 2:08 AM" > does the same when a real process prints it and the daemon ends it` | Yes (passed on `HEAD`) | Same single-candidate startup-retry loop as U1. | Same `freshRefusals` fix in `delegations.ts` and `usage-preflight.ts`. Test kept untouched. |
| `fleet-acceptance.usage.integration.test.ts`: `U4. a launch into an exhausted account and bucket is refused before spawn...` | Yes (passed on `HEAD`) | Test asserted the old rule: pre-recorded ledger exhaustions with `reader: () => null` and `probe: budget-spent` refusing with `876-no-quota`. | Rewrote U4 to verify recorded-only launches unverified, and a fresh live reader exhaustion for `agy2` and `agy3` still refuses before spawn with both resets, `available now: claude2`, and no `run`/`probe` calls. |
| `fleet-acceptance.usage.integration.test.ts`: `U4b. the daemon refuses the same launch before it starts a process` | Yes (passed on `HEAD`) | Test asserted the old rule: recorded ledger row only with `reader: () => null` refusing `delegation.start`. | Rewrote U4b so `usage.reader` returns the fresh exhausted reading for `codex-a`, keeping the assertion that `delegation.start` refuses with `no-quota` (`876-no-quota`) and starts no process. |
| `fleet-acceptance.usage.integration.test.ts`: `U5. an agy account out of Claude quota keeps Argon as a separate bucket, and an Argon launch on it proceeds` | Yes (passed on `HEAD`) | Test asserted the old rule: recorded `claude` exhaustion alone refusing `[agy2:claude]`. | Rewrote U5 to assert both recorded-only ordering (`[claude, argon]` chooses `argon` on the same account) and live reader refusal (`claude` exhausted refuses `claude` while `argon` on `agy2` still proceeds). |
| `usage-preflight-command.test.ts`: `checks a recorded exhaustion live and returns 0 when nothing refuses (PROJ-169)` & `returns 75...` | Yes (TypeScript errors; passed at runtime under Vitest) | `ProbeOutcome` mocks omitted `rows` (`available`) and `evidence` + normalized `LedgerRow` fields (`exhausted`), failing `tsc --noEmit`. | Updated mocks in `usage-preflight-command.test.ts` (and matching mocks in `usage-preflight.test.ts`) to match `ProbeOutcome` (`rows: []`, `normalizeLedgerRow(...)`, `evidence`). |

## Verification

| Command | Result | Status |
| --- | --- | --- |
| `git worktree add /tmp/proj169-base HEAD` + `cd /tmp/proj169-base/cli && npx vitest run src/daemon/delegations.test.ts src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts src/daemon/usage-preflight-command.test.ts --maxWorkers=1` + `git worktree remove /tmp/proj169-base` | Exit 0 — `3 passed (3)`, `43 passed \| 1 skipped (44)` (`EIGHT76_USAGE_LIVE_CHECKS` conditional live test) | Observed (before edits) |
| `cd cli && npx tsc --noEmit -p .` | Exit 2 — 4 errors in `usage-preflight-command.test.ts` (2) and `usage-preflight.test.ts` (2) | Observed (before edits) |
| `cd cli && npx vitest run src/daemon/delegations.test.ts src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts src/daemon/usage-preflight-command.test.ts --maxWorkers=1` | Exit 1 — `2 failed \| 1 passed (3)`, `9 failed \| 35 passed \| 1 skipped (45)` | Observed (before edits) |
| `cd cli && npx tsc --noEmit -p .` | Exit 0 — 0 errors | Observed (after edits) |
| `cd cli && npx vitest run src/daemon --maxWorkers=1` | Exit 0 — `71 passed (71)`, `745 passed \| 1 skipped (746)` (`178.95s`) | Observed (after edits) |
| `npx eslint cli/src/daemon/delegations.ts cli/src/daemon/preflight.test.ts cli/src/daemon/usage-ledger.ts cli/src/daemon/usage-preflight.ts cli/src/daemon/usage-preflight.test.ts cli/src/daemon/usage-preflight-command.test.ts cli/src/daemon/usage-probe.ts cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts` | Exit 0 — 0 errors (7 pre-existing unused-var warnings on untouched lines) | Observed (after edits) |
| `cd /root/wt/agent-tools-main && pnpm agent-tools:build` | Exit 0 — built `cli` and `mcp` bundles and passed all CLI/MCP smoke checks (`dist/build-info.json ea628bcd9402 (dirty)`) | Observed (after edits) |

## Not done

- No commits, pushes, or MCP writes were performed (per task constraints).
- `docs.check` could not run under the delegated credential (`Docs: Unavailable: The delegated credential cannot perform this operation` in `projects_context`) and `fix-proj-169.md` forbids MCP writes.
- The opt-in live test (`EIGHT76_USAGE_LIVE_CHECKS=1` in `usage-preflight-command.test.ts`) was not run (remains conditionally skipped as on `HEAD`).
