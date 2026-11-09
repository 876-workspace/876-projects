# Phase 6c: Codex goal line, trigger guard and goal verification

Size: M. Worker: Gemini (agy2). Parent: `briefs/06-routing-and-features.md`, section "Codex goal and trigger guard (06c)". Depends on 06a and 06b (accepted).

## Goal

Every Codex worker that 876 launches is told to create a goal for its Brief's objective when the project allows it. Prompts never carry trigger words of disallowed features. After the worker exits, 876 records whether the goal was created and shows it in `delegation_status`. Proven by the CLI and MCP tests below.

## Context

- `buildWorkerPreamble({ brief, cwd, continuationNote })` (`cli/src/daemon/delegations.ts` ~89) returns lines joined by `\n`. It is used for local launches and, split at the first line, for T3 (`startT3Delegation`).
- `startDelegation` (~171): knows `profile.harness` (or the resolved profile's harness key; check the `LaunchProfileEntry` type), `execution`, `brief`, and `warnings`. After 06b it fetches project preferences; extend that fetch with the feature keys.
- Feature utilities (06a, `@876/projects/agent-features`): `AGENT_FEATURES`, `effectiveFeature`, `featurePolicyKey`, `featurePersonalKey`, `removeTriggerWords`.
  - The personal value needs the user behind the orchestrator. The daemon does not know it, so use the policy only (`personal = 'inherit'`) and note this in the report.
- Runtime-binding metadata and Codex rollout paths: `cli/src/daemon/session-artifacts.ts` (`sessionArtifacts(entry, session)`), invoked in `finalize` (`cli/src/daemon/engine.ts` ~660). Read it to find where the Codex rollout path (`transcriptPath` or similar) is known and how metadata is returned into the terminal runtime update.
- Codex rollout format: JSONL `{ type, payload }`. Tool calls are `type: 'response_item'` with `payload.type` in `function_call | custom_tool_call` and `payload.name`. Events are `type: 'event_msg'` with `payload.type`.
- `DelegationStatus` (SDK; `grep -n "delegationStatusSchema" sdk/src -r`) and `formatDelegationStatusLines` (`mcp/src/delegate-tools.ts` ~74). Find where runtime-binding metadata reaches the status (`runtime.metadata` was exposed on sessions in agent-delegation Phase 09).
- Launch profiles: `HARNESS_LAUNCH_PROFILES` (`sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts`) and `cli/src/harnesses/*codex*`.
- Texts: `guidance/runtime-text.md` §5 (goal line, ask note, status line) and the removal warning added by 06b's parent brief: `Removed a feature keyword that is not allowed here: {word}.`. If that line is not yet in §5, write `TODO(guidance)` and report it.

## Scope

You may change only: `cli/src/daemon/delegations.ts`, `cli/src/daemon/session-artifacts.ts`, `cli/src/daemon/codex-goal.ts` (new) and its test, `sdk/src/types.ts` or the module that defines `delegationStatusSchema` (one optional field), the API code that builds `DelegationStatus` from the runtime binding (one field), `mcp/src/delegate-tools.ts` (`formatDelegationStatusLines`), `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` (only if `--ephemeral` is present), and tests.

## Steps

1. **Preamble options.** Change the signature to `buildWorkerPreamble(params: WorkerPreambleParams & { harness?: string; goal?: FeaturePolicy })`. When `params.harness === 'codex'`, `params.goal === 'allow'` and `brief.objective` is non-empty, insert as the **first** line:

```ts
`Before anything else, call create_goal with this objective: ${brief.objective.replace(/\s+/g, ' ').trim()}`
```

   All other lines are unchanged.
2. **`startDelegation`:**
   - Add `featurePolicyKey('codex-goals')` and the policy keys of every feature to the preferences fetch.
   - `goal = effectiveFeature(<codex-goals policy value or 'allow'>, 'inherit')`.
   - `allowedFeatures` = the feature keys whose effective value is `allow`.
   - Pass `harness` and `goal` to `buildWorkerPreamble` on both the local and T3 paths.
   - If `goal === 'ask'` and the harness is `codex`, push the exact §5 note to `warnings`.
   - Pass the final prompt through `removeTriggerWords(prompt, allowedFeatures)`. For each removed word, push `Removed a feature keyword that is not allowed here: {word}.`. Do the same for the T3 prompt.
3. **Goal verification** (`cli/src/daemon/codex-goal.ts`):

```ts
export type GoalState = 'created' | 'missing' | 'unknown'

export async function codexGoalState(rolloutPath: string | null, read = (p: string) => readFile(p, 'utf8')): Promise<GoalState> {
  if (!rolloutPath) return 'unknown'
  let text: string
  try { text = await read(rolloutPath) } catch { return 'unknown' }
  for (const line of text.split('\n')) {
    if (!line.includes('goal')) continue
    try {
      const record = JSON.parse(line) as { type?: string; payload?: { type?: string; name?: string } }
      const p = record.payload
      if (record.type === 'response_item' && (p?.type === 'function_call' || p?.type === 'custom_tool_call') && p.name === 'create_goal') return 'created'
      if (record.type === 'event_msg' && typeof p?.type === 'string' && p.type.includes('goal')) return 'created'
    } catch { /* skip malformed lines */ }
  }
  return 'missing'
}
```

   In `session-artifacts.ts`, for Codex entries, add `goal: await codexGoalState(<rollout path>)` to the metadata returned into the terminal runtime update.
4. **Status:** `DelegationStatus` gains `goal: z.enum(['created', 'missing', 'unknown']).optional()`, filled from the runtime binding metadata `goal`. In `formatDelegationStatusLines`, for children whose `harness === 'codex'` and `goal` set, append the line `goal: ${goal}` after the existing lines.
5. **No `--ephemeral`:** search the Codex launch profile and adapter. If `--ephemeral` appears in the Codex command, remove it and note it in the report. If it does not, write "not present" in the report.

## Tests to write

1. `buildWorkerPreamble`: Codex with `goal: 'allow'` starts with the exact goal line (whitespace in the objective collapsed); Codex with `'ask'` has no goal line; Claude has no goal line; no objective means no line.
2. `startDelegation`: `ask` pushes the exact note, and a disallowed trigger word in the Brief objective is replaced with `[removed]` plus the exact warning. Build the word from fragments in the test.
3. `codexGoalState`: a `custom_tool_call` named `create_goal` gives `created`; an `event_msg` with `payload.type` `thread_goal_updated` gives `created`; a file without either gives `missing`; a null path or unreadable file gives `unknown`; malformed lines are skipped.
4. MCP: a Codex child prints `goal: created`, and a Claude child prints no goal line.

## Done when

- `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/codex-goal.test.ts src/daemon/session-artifacts.test.ts` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run src/delegate-tools.test.ts` passes, and the MCP typecheck is clean. Observed.
- CLI typecheck clean, or could not run here.

## Not in this brief

A real Codex run. The orchestrator does it during review.

## Report

`plans/preferences-and-planning-records/reports/06c-codex-goal-and-trigger-guard-report.md`.
