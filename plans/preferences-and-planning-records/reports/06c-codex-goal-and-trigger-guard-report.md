---
brief: 06c-codex-goal-and-trigger-guard
status: complete
result: Added the Codex goal preamble line, prompt trigger-word guard, rollout goal verification, and delegation_status goal output across CLI, SDK, and MCP.
worker:
  harness: agy
  account: agy3
  model: gemini-4-argon
  effort: high
started: 2026-11-09T23:24:23Z
ended: 2026-11-09T23:36:30Z
attempt: 1
---

# Phase 6c report: Codex goal line, trigger guard and goal verification

## Outcome

complete. `buildWorkerPreamble` now accepts optional `harness` and `goal` fields and prepends the exact Codex `create_goal` instruction line when `harness === 'codex'`, `goal === 'allow'`, and `brief.objective` is non-empty. `startDelegation` fetches the project's feature policy keys alongside the delegation rule keys, computes `goal` and `allowedFeatures` using `effectiveFeature(policy, 'inherit')`, records the `ask` warning when `goal === 'ask'` on Codex, and strips disallowed feature trigger words from both local and T3 prompts with per-word warnings. On session exit, `codexGoalState` inspects the Codex rollout JSONL file and `createSessionArtifacts` stores `goal: 'created' | 'missing' | 'unknown'` in the runtime-binding metadata, which `toDelegationStatus` exposes on `DelegationStatus` and `formatDelegationStatusLines` prints as `goal: <state>` for Codex children. Checked `HARNESS_LAUNCH_PROFILES` and `cli/src/harnesses/*` for `--ephemeral`: not present.

## Changes

| Path                                       | Change                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/src/daemon/codex-goal.ts`             | Added `GoalState` and `codexGoalState(rolloutPath, read)` to inspect Codex rollout JSONL files for `create_goal` tool calls or goal `event_msg` records.                                                                                                                            |
| `cli/src/daemon/codex-goal.test.ts`        | Added unit tests for `codexGoalState` covering `custom_tool_call`, `event_msg` (`thread_goal_updated`), missing goal records, null/unreadable files, and malformed JSONL lines.                                                                                                     |
| `cli/src/daemon/session-artifacts.ts`      | Recorded `goal: await codexGoalState(transcriptPath)` in runtime-binding metadata for `codex` and `codex-cli` entries.                                                                                                                                                              |
| `cli/src/daemon/session-artifacts.test.ts` | Extended Codex transcript tests to verify `goal` metadata for present and missing rollout files.                                                                                                                                                                                    |
| `cli/src/daemon/delegations.ts`            | Extended `buildWorkerPreamble` with `{ harness, goal }`, extended project preference fetching with feature policy keys (`featurePolicyKey('codex-goals')` and all `AGENT_FEATURES`), added the `ask` warning for Codex, and guarded local and T3 prompts with `removeTriggerWords`. |
| `cli/src/daemon/delegations.test.ts`       | Added unit and daemon tests for the Codex goal line in `buildWorkerPreamble`, the `ask` warning, and trigger-word removal with warning emission in `startDelegation`.                                                                                                               |
| `sdk/src/delegations.ts`                   | Added optional `goal: z.enum(['created', 'missing', 'unknown']).optional()` to `delegationStatusSchema` and extracted `goal` from `binding.metadata` in `toDelegationStatus`.                                                                                                       |
| `sdk/src/delegations.test.ts`              | Added unit test verifying `toDelegationStatus` extracts `goal` from runtime-binding metadata.                                                                                                                                                                                       |
| `mcp/src/delegate-tools.ts`                | Updated `formatDelegationStatusLines` to append `goal: ${child.goal}` for children with `harness === 'codex'` and `goal` set.                                                                                                                                                       |
| `mcp/src/delegate-tools.test.ts`           | Updated `delegation_status` tests to verify a Codex child prints `goal: created` while a Claude child prints no goal line.                                                                                                                                                          |

## Contracts added or changed

- `buildWorkerPreamble(params: WorkerPreambleParams & { harness?: string; goal?: FeaturePolicy }): string` in `cli/src/daemon/delegations.ts`
- `GoalState = 'created' | 'missing' | 'unknown'` and `codexGoalState(rolloutPath: string | null, read?: (p: string) => Promise<string>): Promise<GoalState>` in `cli/src/daemon/codex-goal.ts`
- `delegationStatusSchema` / `DelegationStatus` in `sdk/src/delegations.ts`: added `goal?: 'created' | 'missing' | 'unknown'`

## Decisions taken and deviations

- Personal feature preference values (`agents.feature.<key>.personal`) require knowing the user identity behind the orchestrator, which the daemon does not have; `startDelegation` therefore evaluates `effectiveFeature(policy, 'inherit')` using the project policy only.
- Searched `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` and `cli/src/harnesses/*` for `--ephemeral`: not present.
- `delegationStatusSchema` and `toDelegationStatus` both reside in `sdk/src/delegations.ts` (re-exported by `sdk/src/types.ts` and consumed by `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`), so both schema and runtime-binding metadata extraction were updated in `sdk/src/delegations.ts`.

## Verification

| Command                                                                                                                                                                                                                                                                                                                                               | Result                                                                                                                        | Observed / not run / could not run here                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/codex-goal.test.ts src/daemon/session-artifacts.test.ts`                                                                                                                                                                                                  | 3 test files passed (30 tests)                                                                                                | observed                                                                                     |
| `pnpm --filter @876/projects exec vitest run src/delegations.test.ts`                                                                                                                                                                                                                                                                                 | 1 test file passed (7 tests)                                                                                                  | observed                                                                                     |
| `pnpm --filter @876/projects-mcp exec vitest run src/delegate-tools.test.ts`                                                                                                                                                                                                                                                                          | 1 test file passed (13 tests)                                                                                                 | observed                                                                                     |
| `pnpm exec prettier --write cli/src/daemon/codex-goal.ts cli/src/daemon/codex-goal.test.ts cli/src/daemon/session-artifacts.ts cli/src/daemon/session-artifacts.test.ts cli/src/daemon/delegations.ts cli/src/daemon/delegations.test.ts sdk/src/delegations.ts sdk/src/delegations.test.ts mcp/src/delegate-tools.ts mcp/src/delegate-tools.test.ts` | formatted cleanly (exit 0)                                                                                                    | observed                                                                                     |
| `pnpm exec eslint cli/src/daemon/codex-goal.ts cli/src/daemon/codex-goal.test.ts cli/src/daemon/session-artifacts.ts cli/src/daemon/session-artifacts.test.ts cli/src/daemon/delegations.ts cli/src/daemon/delegations.test.ts sdk/src/delegations.ts sdk/src/delegations.test.ts mcp/src/delegate-tools.ts mcp/src/delegate-tools.test.ts`           | 0 errors, 0 warnings (exit 0)                                                                                                 | observed                                                                                     |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                                                                                       | killed with exit 137 when host available RAM was ~2.3 GB                                                                      | could not run here (2400 MB heap exceeded available physical RAM; re-ran with 1500 MB below) |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=1500 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                                                                                       | clean (exit 0)                                                                                                                | observed                                                                                     |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                                                                                       | 0 errors in daemon/delegation/artifact files; 3 pre-existing errors in `src/plans.ts` from parallel brief 07c                 | observed                                                                                     |
| `sdk` / `apps/api` / web root `tsc --noEmit`                                                                                                                                                                                                                                                                                                          | types not checked on this host (per shared rules §4; changes manually inspected for null/undefined, BigInt/number, and await) | not run (forbidden by host limits in shared rules §4)                                        |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- `codexGoalState(rolloutPath, read)` is exported from `cli/src/daemon/codex-goal.ts`.
- `createSessionArtifacts` sets `metadata.goal` to `'created' | 'missing' | 'unknown'` for `codex` and `codex-cli` sessions even when `transcriptPath` is `null` (which yields `'unknown'`).
- `--ephemeral` is not present in `HARNESS_LAUNCH_PROFILES` or `cli/src/harnesses/*`.

## Orchestrator review

Accepted (attempt 1). CLI daemon suite passes (daemon.integration fails only under whole-suite load; passes alone, 12/12); MCP 725 passed; the MCP tool-count test updated for plan_import. Real `codex exec` goal check still to run.

## Orchestrator goal check (real `codex exec`, 2026-11-10)

Codex's own models were out of usage, so the check ran `codex exec` 0.167.0 through an OpenRouter provider (`wire_api=responses`) with `nvidia/nemotron-3-ultra-550b-a55b:free`, using the 06c preamble line "Before anything else, call create_goal with this objective: ...". The session record (`~/.codex/sessions/2026/11/10/rollout-...01a1c311-8b3b-7e50-9acb-6e2b63e0a485.jsonl`) contains a `function_call` named `create_goal` with its output, later an `update_goal` call, and the task completed. `codexGoalState(rolloutPath)` returns `created` for that file and `unknown` for a missing path (observed). Note: the `--json` stream does not show goal calls; only the rollout does, so verification must read the rollout, as 06c does. This confirms the prompt-driven activation and the verifier; it does not prove behaviour with a GPT-class Codex model.
