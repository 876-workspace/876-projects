# Phase 6: Model rules, brief-size limits, costly features and the Codex goal

Size: M (child briefs 06a–06c). Wave 2. Depends on 01 (preferences) and 05 (brief size).

## Goal

876 enforces the project's model allow and deny lists, brief-size limits, delegation depth and concurrency, and its costly-feature policy wherever it launches a worker. It reports breaches by agents it only observes. Generated text never contains feature trigger words. Every Codex worker that 876 launches is told to create a goal, and 876 checks that it did.

## Context (verified 2026-11-09)

- **Server delegation:** `createDelegation(...)` (`apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` ~87).
  - It validates the parent, Brief, Run and depth (`ancestry.depth > (targetRun.delegationMaxDepth ?? 2)` → `projects/execution-max-depth`).
  - It records `requestedHarness`, `requestedModel`, `requestedEffort` and `requestedProfile` from `body.target`, then calls `repository.createManagedDelegation(...)`.
  - Body schema: `createDelegationBodySchema` (`delivery.schemas.ts` ~1077).
- **Daemon launch:** `startDelegation(options)` (`cli/src/daemon/delegations.ts` ~171).
  - It reads the Execution and Brief, builds `target`, and calls `resolveProfileWithSdk(host, projects, organizationId, { target, role, policy, now })` (`cli/src/daemon/profiles.ts` ~482) to choose a launch profile. It then preflights, builds the prompt with `buildWorkerPreamble({ brief, cwd, continuationNote })` (~89) and launches.
  - `DelegationStartResult` carries `warnings: string[]`.
- **Daemon exit:** `finalize(entry)` (`cli/src/daemon/engine.ts` ~595).
  - Session artifacts (transcript paths, resume metadata) come from `sessionArtifacts` (`cli/src/daemon/session-artifacts.ts`, agent-delegation Phase 09), which records Codex rollout paths in the runtime-binding metadata.
- **Notices:**
  - `EXECUTION_NOTICE_KINDS` (`sdk/src/notices.ts`);
  - producers in `apps/api/src/modules/delivery/delivery.notice-service.ts` (for example `produceChildConnectedNotice(params)` ~66);
  - MCP `formatDelegationStatusLines(child)` (`mcp/src/delegate-tools.ts` ~74).
- **Codex rollout** (verified on this host): JSONL lines `{ type, payload }`.
  - Tool calls are `response_item` payloads of type `function_call` or `custom_tool_call` with `name`.
  - Events are `event_msg` payloads with `type`.
  - The Codex binary emits telemetry `codex.goal.created` and the app-server notification `thread/goal/updated`. The exact rollout record for a goal could not be observed locally, so verification accepts either a `create_goal` tool call or an `event_msg` whose `payload.type` contains `goal`.
- **Preferences** from 01b: `delegation.models.allowed`, `delegation.models.denied`, `delegation.briefSizeLimits`, `delegation.maxDepth`, `delegation.maxConcurrentWorkers`, `delegation.autoFallback`, `modelSelectorSchema`, `briefSizeSchema`.

## Decisions that apply

- **D07**: "`delegate` refuses explicit targets below the brief's size and skips them when no target is given."
- **D09**: "Default `agents.features.codex:goals` = `allow`." "The daemon checks the Codex session record for the goal and reports `goal: created | missing` in delegation status." "Never use `--ephemeral` for Codex workers with goals."
- **D10**:
  - "Policy … `allow | ask | disable`. Personal (user): `inherit | allow | ask | disable`. The effective value is the more restrictive of the two."
  - "Defaults: premium features `disable`; `codex:goals` `allow`."
  - "876 never emits a known trigger keyword for a feature that is not allowed."
  - "`delegate` refuses disallowed premium arguments. Observed launches are surfaced in notices, not blocked."
- Principle 4: never gate a launch 876 did not make.
- **Refinement recorded here:** the feature catalog lives in `sdk/src/agent-features.ts`, keyed by harness, rather than in the AI catalog's harness seed (whose `capabilities` are booleans). The preference keys are `agents.feature.<feature key>` (policy) and `agents.feature.<feature key>.personal` (user).

## Target behaviour

### Feature catalog and preferences (06a)

```ts
export const AGENT_FEATURES = [
  { key: 'codex-goals', harness: 'codex', costClass: 'standard', label: 'Codex goals', defaultPolicy: 'allow',
    description: 'Codex keeps working toward a goal across turns until it is met or blocked.' },
  { key: 'claude-workflow', harness: 'claude-code', costClass: 'premium', label: 'Claude Code dynamic workflows', defaultPolicy: 'disable',
    description: 'Claude Code runs a multi-agent workflow for a turn. Uses much more of your plan.', triggerWords: ['ultra' + 'code'] },
  { key: 'claude-cloud-review', harness: 'claude-code', costClass: 'premium', label: 'Claude Code cloud review', defaultPolicy: 'disable',
    description: 'A billed multi-agent code review in the cloud.' },
] as const
```

(`triggerWords` is built from fragments so source files never contain the literal word.)

- For each feature, the catalog gains two preference definitions:
  - `agents.feature.<key>`: enum `allow | ask | disable`, default `defaultPolicy`, scopes organization/team/project, `enforced: true`, `agentVisible: true`, `agentLabel` = the feature label, `display` = the value;
  - `agents.feature.<key>.personal`: enum `inherit | allow | ask | disable`, default `inherit`, scope user, `enforced: true`, `agentVisible: false`.
- `effectiveFeature(policy, personal)`: rank `disable` 2, `ask` 1, `allow` 0. `inherit` → policy. Otherwise the higher rank wins.
- `findTriggerWords(text): string[]` and `removeTriggerWords(text, allowedFeatureKeys): { text, removed: string[] }`.

### Enforcement (06b)

- **Server** (`createDelegation`), only for explicit targets. It resolves the target model with `resolveCatalogModel(…, recordObservation: false)` and the project's preferences, then checks in order:
  1. denied: any selector in `delegation.models.denied` matches → `projects/model-not-allowed`;
  2. not allowed: `delegation.models.allowed` is non-empty and none matches → `projects/model-not-allowed`;
  3. size: the Brief has a `size` larger than the first matching `delegation.briefSizeLimits` entry's `maxSize` → `projects/brief-size-exceeds-route`;
  4. depth: `ancestry.depth > min(targetRun.delegationMaxDepth ?? 2, delegation.maxDepth)` → existing `projects/execution-max-depth`;
  5. concurrency: the parent's open children (status `queued`, `starting` or `running`) ≥ `delegation.maxConcurrentWorkers` → `projects/delegation-limit-reached`.

  Selector match: `harness` (if given) equals the harness key, **and** `model` (if given) equals the canonical key or the raw identifier, **and** `family` (if given, with a trailing `*` prefix rule) matches the family.
- **Daemon**, with no explicit target: it fetches the same preferences for the project (`projects.preferences.list(org, { projectId, keys })`). Profile candidates whose harness or model fail rules 1–3 are skipped. `delegation.autoFallback = 'never'` disables the existing single automatic fallback.
- **Observed children:** when a child Execution connects (`produceChildConnectedNotice` path) and its model fails rule 1 or 2, produce notice `policy.model-denied` for the parent, with the exact text in `runtime-text.md` §6. Nothing is blocked.

### Codex goal and trigger guard (06c)

- `buildWorkerPreamble` gains `options: { harness?: string; goal?: 'allow' | 'ask' | 'disable'; allowedFeatures: string[] }`.
  - For harness `codex` with `goal === 'allow'` and a Brief objective, the first line is the §5 goal line.
  - With `'ask'`, the start result gets the §5 note in `warnings`.
  - The final prompt passes through `removeTriggerWords`; removed words add the warning `Removed a feature keyword that is not allowed here: {word}.` (add this text to `runtime-text.md` §5).
- Goal verification at exit, for Codex Executions: find the rollout path from the runtime-binding artifacts and scan it. A `create_goal` tool call or an `event_msg` goal type gives `created`; a readable file with neither gives `missing`; no file gives `unknown`. Store it in the runtime-binding metadata as `goal`. `DelegationStatus` gains `goal?: 'created' | 'missing' | 'unknown'`, and `formatDelegationStatusLines` prints `goal: {value}` for Codex children (§5).
- Never pass `--ephemeral` to Codex in launch profiles. Check `HARNESS_LAUNCH_PROFILES` and the Codex harness adapter, and remove it if present.

## Agent-facing text

`guidance/runtime-text.md` §5 and §6; `guidance/errors.md` rows 06; the feature labels and descriptions above (user-facing settings text; copy exactly).

## Child briefs

| Brief | What                                                                          | Worker                                         |
| ----- | ----------------------------------------------------------------------------- | ---------------------------------------------- |
| 06a   | Feature catalog, preference definitions, `effectiveFeature`, trigger utilities | Gemini                                        |
| 06b   | Server and daemon enforcement; `policy.model-denied` notice                   | **Sonnet** (enforcement across server and daemon) |
| 06c   | Codex goal line, trigger guard in prompts, goal verification and status line  | Gemini                                         |

## Done when (phase)

Child briefs accepted.
- A delegation to a denied model is refused.
- A small Brief to a large-limited model passes, and a large Brief to Gemini Flash is refused.
- A Codex delegation prompt starts with the goal line.
- A fake rollout with `create_goal` gives `goal: created`.
- One real `codex exec` child, launched by the orchestrator during review (Codex usage permitting), shows `goal: created`. The orchestrator records the observed rollout record shape in the 06c report.
