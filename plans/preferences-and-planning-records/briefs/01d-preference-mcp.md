# Phase 1d: Preferences in the MCP

Size: S. Worker: Gemini (agy2). Parent: `briefs/01-preference-registry.md`, section "MCP". Depends on 01c (accepted).

## Goal

Agents see the project's settings as one line at the top of every `guidance_resolve` result, can inspect them with `preferences_resolve`, and are told when settings change. Proven by the MCP tests and typecheck below.

## Context

- `mcp/src/guidance-tools.ts`, `registerGuidanceTools(server, client, config, getFeatures)`: the `guidance_resolve` handler (around lines 136–165) calls `resolveAssignmentGuidance`, filters cards by features, and returns `toolSuccess(<text>, result)`. The text is the joined `listed` card lines.
- After 01b/01c, `result.preferences` is a `ResolvedPreference[]` (`{ key, value, source, sourceScopeId, lockedBy, revision, enforced }`) containing only agent-visible keys.
- `preferenceDefinitions` and `findPreferenceDefinition` come from `@876/projects/preferences`. Each agent-visible definition has `agentLabel`, `display(value)` and maybe `requiresFeature`.
- `getFeatures()` returns `AgentFeatures` (`goals`, `cycles`, …, booleans).
- `mcp/src/live-guidance.ts` (lines ~125–145): when the guidance version advances, it computes `changed` slugs and sets `noticePending.set(session ?? '-', updatedNotice(changed))` **only when** `changed.length` is non-zero.
- `mcp/src/tool-policy.ts`: `MCP_TOOL_POLICY` entries are built with `read(capability, profiles)`. The `full` profile exposes every registered tool (`mcp/src/tool-profile.ts`). A tool with policy profiles `[]` is therefore full-only.
- SDK client: `client.preferences.list(organizationId, { projectId, teamIds, keys })` (after 01c). Find the exact accessor name on the operator client used in `guidance-tools.ts` (`client.guidance…`) and use the same client object.
- Agent-facing text: `plans/preferences-and-planning-records/guidance/tools.md` §"Phase 01" and `guidance/runtime-text.md` §1 and §4.

## Scope

You may change only:

- `mcp/src/guidance-tools.ts`
- `mcp/src/preference-tools.ts` (new)
- `mcp/src/preference-tools.test.ts` (new)
- `mcp/src/live-guidance.ts`
- `mcp/src/tool-policy.ts`
- `mcp/src/tool-definitions.ts` (one registration call)
- existing tests in `mcp/src/` that assert the exact `guidance_resolve` text or the tool inventory, updated to the new behaviour

## Steps

1. **Settings line helper.** Create `mcp/src/preference-tools.ts` with:

```ts
import type { AgentFeatures } from '@876/projects/agent-configuration'
import {
  findPreferenceDefinition,
  type ResolvedPreference,
} from '@876/projects/preferences'

/** guidance/runtime-text.md §1. Empty string when nothing is agent-visible. */
export function settingsLine(
  preferences: readonly ResolvedPreference[],
  features: AgentFeatures
): string {
  const items: string[] = []
  for (const preference of preferences) {
    const definition = findPreferenceDefinition(preference.key)
    if (
      !definition?.agentVisible ||
      !definition.agentLabel ||
      !definition.display
    )
      continue
    if (definition.requiresFeature && !features[definition.requiresFeature])
      continue
    items.push(
      `${definition.agentLabel}: ${definition.display(preference.value)}`
    )
  }
  return items.length ? `Project settings: ${items.join(' · ')}` : ''
}
```

Keep the catalog order. `preferences` arrives in catalog order from the API; do not sort.

2. **`guidance_resolve`.** In the handler, compute `const line = settingsLine(result.preferences ?? [], getFeatures())` and prepend it to the existing text: `[line, existingText].filter(Boolean).join('\n')`. Do not change anything else in the handler. Replace the tool's `description` string with the exact Phase 02 text **only if brief 02c has not done so yet**. 02c owns that description, so leave it unchanged in this brief.

3. **`preferences_resolve`.** In `preference-tools.ts`, export `registerPreferenceTools(server, client, config)`, which registers `preferences_resolve`:
   - `description`: exact text from `guidance/tools.md` §`preferences_resolve`.
   - `inputSchema`: `z.strictObject({ project: z.string().trim().min(1).optional().describe(<text>), teamIds: z.array(z.string().trim().min(1)).max(20).optional().describe(<text>), keys: z.array(z.string().trim().min(1)).max(100).optional().describe(<text>) })`, with the three parameter descriptions from `guidance/tools.md`, exactly.
   - `annotations: { readOnlyHint: true }`.
   - Handler: resolve `project` to a project id the way other tools in `mcp/src/` do (search for an existing helper that turns a project key into an id; reuse it and name it in your report). Call `client.preferences.list(config.organizationId, { projectId, teamIds, keys })`. On error return `toolError(response.error)`. On success return `toolSuccess(text, { preferences: response.data })`. `text` is one line per item: `` `${p.key} = ${JSON.stringify(p.value)} (${p.source}${p.lockedBy ? `, locked by ${p.lockedBy}` : ''})` ``.
   - Wrap the handler in `withToolErrorBoundary` like the other tools.
   - Register it from `tool-definitions.ts` next to `registerGuidanceTools(server, client, config, getFeatures)`: `registerPreferenceTools(server, client, config)`.

4. **Policy.** In `MCP_TOOL_POLICY` add `preferences_resolve: read('projects.read', []),`, so it is full-only. If an inventory test lists tools per profile, update it.

5. **Settings-updated notice.** In `live-guidance.ts`, export `export const SETTINGS_UPDATED_NOTICE = 'Settings updated: call guidance_resolve to read them.'` (text from `runtime-text.md` §4). In the version-change branch, replace `if (changed.length) noticePending.set(session ?? '-', updatedNotice(changed))` with:

```ts
noticePending.set(
  session ?? '-',
  changed.length ? updatedNotice(changed) : SETTINGS_UPDATED_NOTICE
)
```

## Tests to write

- `preference-tools.test.ts`:
  1. `settingsLine` with `planning.repoStorage = 'ask'`, `planning.useGoals = true` and `writing.style = 'model-discretion'`, all features on, returns `Project settings: plans in repo: ask · goals: on · writing: model discretion`.
  2. With `goals: false`, the goals item is dropped.
  3. With an empty list, it returns `''`.
  4. `preferences_resolve` returns the formatted lines from a mocked client, including `, locked by organization`.
- Update the existing `guidance_resolve` tests: text starts with the settings line when `preferences` is non-empty and is unchanged when empty.
- Live guidance test: a version bump with no changed slug produces `SETTINGS_UPDATED_NOTICE`.

## Done when

- `pnpm --filter @876/projects-mcp exec vitest run src/preference-tools.test.ts src/guidance-tools.test.ts src/live-guidance.test.ts` passes (adjust to the test file names that exist; list the ones you ran). Observed.
- MCP typecheck clean: `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`. Observed.

## Not in this brief

`guidance_resolve` description and `targets` (02c). API changes (01c, done).

## Report

`plans/preferences-and-planning-records/reports/01d-preference-mcp-report.md`.
