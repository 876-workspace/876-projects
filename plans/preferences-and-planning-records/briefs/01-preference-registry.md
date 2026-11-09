# Phase 1: Preference registry

Size: L (implemented through child briefs 01a–01d, each S or M). Wave 1. Depends on nothing.

## Goal

Organizations, teams, projects and individual users can store typed settings that inherit and lock correctly, every change is revisioned and audited, and agents see the settings that concern them in `guidance_resolve` and `preferences_resolve`.

## Context (what exists on `main`, verified 2026-11-09)

- Table `PreferenceValue` (`apps/api/prisma/schema/preference.prisma`): `id, organizationId, key, scopeType, scopeId, value Json, locked, updatedBy, createdAt, updatedAt`, unique `(organizationId, key, scopeType, scopeId)`. `scopeType` is a plain string column.
- SDK `sdk/src/preferences/`:
  - `definitions.ts`: `PreferenceDefinition { key, description, scopes, schema, default }`, `definePreference`, an empty `preferenceDefinitions` catalog, `findPreferenceDefinition`.
  - `resolver.ts`: `resolvePreference(definition, overrides, context)` (project > team > organization > default; a broader lock wins) and `resolvePreferences`.
  - `../types/preferences.ts`: `preferenceScopeTypeSchema` (`organization | team | project`), `PREFERENCE_SCOPE_RANK`, `preferenceValueSchema`, `resolvedPreferenceSchema`, `preferenceContextSchema`, `preferenceWriteInputSchema`, `preferenceDeleteInputSchema`.
  - Package subpath `@876/projects/preferences` (index re-exports the three files).
- SDK resource `sdk/src/resources/preferences.ts` (`createPreferencesResource`: list, retrieve, set, clear).
- API module `apps/api/src/modules/preferences/`:
  - `preferences.routes.ts`: all four routes behind `requireInternalKey`.
  - `preferences.controller.ts`: writes need `authorizeProjectsScope(req, 'projects.platform.manage')`.
  - `preferences.service.ts` (`list`, `retrieve`, `set`, `clear`) and `preferences.repository.ts`.
- Guidance version counter: `bumpVersion(tx, organizationId, at)` (private) and `publishedVersion` in `apps/api/src/modules/guidance/guidance.repository.ts`. Running MCPs re-check the version at most every 60 s and announce changes.
- Acting user and permissions on API requests: `getSessionUserId(res) ?? req.header('x-actor-user-id')` (see `apps/api/src/modules/module-state/module-state.routes.ts`); `requireInternalKeyOrSession(requirement)` in `apps/api/src/http/session-auth.ts` sets `x-actor-permissions` from Core on the session path, while internal callers attest it.
- MCP: `guidance_resolve` in `mcp/src/guidance-tools.ts` (`registerGuidanceTools`, `resolveAssignmentGuidance`). It already filters by org features (`getFeatures()`).

## Decisions that apply

- **D01**: "A choice … is a typed catalog key … stored in `PreferenceValue`. Wording … is a guidance artifact." No new keys go into `ProjectDevelopmentPolicy` or `agentRoutingPolicy`.
- **D02**: "`PreferenceScopeType` gains `user` (scopeId = userId; only that user reads and writes it). Precedence, narrowest first: user → project → team → organization → default. Broader locks win." "`PreferenceValue` gains `revision`, an audit table, and optimistic concurrency." Advisory keys rank below the user's own instructions, while enforced keys are checked by the server and exclude `user` unless they are a personal choice within a ceiling.
- **D03**: compact settings line at startup through `guidance_resolve`; `preferences_resolve` for inspection; a preference write advances the org's guidance version.
- **Deferred to Phase 16 (later):** profiles, edition lock source and the `preferenceDefinitions` extension slot. **Do not build them in Phase 01.**

## Target behaviour

### Scopes and resolution

- Scope types: `organization`, `team`, `project`, `user`. Rank (narrow wins): organization 0, team 1, project 2, user 3.
- `resolvePreference(definition, overrides, context)` gains `context.userId?: string`. A `user` row applies only when `row.scopeId === context.userId`. With no `userId`, user rows are ignored. Lock rule unchanged: the broadest locked applicable row wins.
- `ResolvedPreference` gains `revision: number | null` (the winning row's revision; null for default) and `enforced: boolean` (from the definition).

### Definition metadata

```ts
export interface PreferenceDefinition<S extends z.ZodType = z.ZodType> {
  key: string
  description: string // settings UI help text
  scopes: readonly PreferenceScopeType[]
  schema: S
  default: z.infer<S>
  group: 'planning' | 'writing' | 'delegation' | 'usage' | 'live-view'
  label: string // settings UI label
  enforced: boolean // true: the server enforces it; false: advisory
  agentVisible: boolean // included in guidance_resolve preferences and the settings line
  agentLabel?: string // label in the settings line; required when agentVisible
  display?: (value: z.infer<S>) => string // value in the settings line; required when agentVisible
  requiresFeature?: keyof AgentFeatures // MCP drops the item when this org feature is off
}
```

### Catalog (exact; brief 01b holds the code)

| Key                               | Schema                                                                                                                                       | Default            | Scopes                            | Enforced | Agent-visible (agentLabel)               |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------- | -------- | ---------------------------------------- |
| `planning.repoStorage`            | enum `ask`, `during-work`, `permanent`, `never`                                                                                              | `ask`              | organization, team, project       | yes      | yes (`plans in repo`)                    |
| `planning.repoFolder`             | string 1–200, no leading `/`, no `..`                                                                                                        | `plans`            | organization, team, project       | no       | no                                       |
| `planning.recordsIn876`           | enum `always`, `when-reachable`, `never`                                                                                                     | `when-reachable`   | organization, team, project       | no       | yes (`records in 876`)                   |
| `planning.phaseNumbering`         | enum `numeric`, `alphabetic`                                                                                                                 | `numeric`          | organization, team, project       | no       | no                                       |
| `planning.useGoals`               | boolean                                                                                                                                      | `true`             | organization, team, project       | no       | yes (`goals`, requiresFeature `goals`)   |
| `planning.useCycles`              | boolean                                                                                                                                      | `true`             | organization, team, project       | no       | yes (`cycles`, requiresFeature `cycles`) |
| `planning.useMilestones`          | boolean                                                                                                                                      | `false`            | organization, team, project       | no       | yes (`milestones`)                       |
| `writing.style`                   | enum `model-discretion`, `concise`, `detailed`, `custom`                                                                                     | `model-discretion` | organization, team, project, user | no       | yes (`writing`)                          |
| `plans.detailLevel`               | enum `adaptive`, `detailed`, `exhaustive`                                                                                                    | `detailed`         | organization, team, project       | no       | yes (`plans`)                            |
| `briefs.detailLevel`              | enum `adaptive`, `detailed`, `exhaustive`                                                                                                    | `detailed`         | organization, team, project       | no       | yes (`briefs`)                           |
| `briefs.requireGoal`              | boolean                                                                                                                                      | `true`             | organization, team, project       | no       | no                                       |
| `reports.style`                   | enum `adaptive`, `structured`, `strict`                                                                                                      | `adaptive`         | organization, team, project       | no       | yes (`reports`)                          |
| `delegation.models.allowed`       | array (≤ 50) of model selector                                                                                                               | `[]`               | organization, team, project       | yes      | yes (`models allowed`)                   |
| `delegation.models.denied`        | array (≤ 50) of model selector                                                                                                               | `[]`               | organization, team, project       | yes      | yes (`models denied`)                    |
| `delegation.briefSizeLimits`      | array (≤ 50) of `{ selector, maxSize: small \| medium \| large }`                                                                            | seeded (below)     | organization, team, project       | yes      | no                                       |
| `delegation.maxDepth`             | integer 1–5                                                                                                                                  | `2`                | organization, team, project       | yes      | no                                       |
| `delegation.maxConcurrentWorkers` | integer 1–20                                                                                                                                 | `3`                | organization, team, project       | yes      | no                                       |
| `delegation.autoFallback`         | enum `once`, `never`                                                                                                                         | `once`             | organization, team, project       | yes      | no                                       |
| `usage.tracking`                  | enum `on`, `off`                                                                                                                             | `on`               | organization, project, user       | yes      | no                                       |
| `usage.caution`                   | enum `normal`, `careful`                                                                                                                     | `normal`           | organization, project, user       | no       | yes (`usage`)                            |
| `usage.budget`                    | `{ period: 'month', amount: number > 0, currency: 3-letter, warnAtPercent: int[] (1–100, ≤ 5), mode: 'warn' \| 'block-delegation' } \| null` | `null`             | organization, team, project       | yes      | no                                       |
| `liveView.include`                | array of enum `research`, `planning`, `implementation`, `review`, `verification`, `documentation` (≥ 1)                                      | all six            | organization, project, user       | no       | no                                       |

Model selector: `{ harness?: string (1–100); model?: string (1–200); family?: string (1–200) }` with at least one field.

Seeded `delegation.briefSizeLimits` default: `[{ selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' }]`. Any model not matched takes `large`.

### Writes, revisions, audit and permissions

- `PreferenceValue.revision Int @default(1)`. Every update increments it. A write may pass `expectedRevision`; if the row exists and its revision differs, the write fails with `projects/preference-revision-conflict`. On create, `expectedRevision` must be absent or `0`.
- New table `PreferenceAudit { id, organizationId, key, scopeType, scopeId, action ('set' | 'clear'), previousValue Json?, value Json?, locked, revision Int, actorUserId?, actorAppId?, createdAt }`. One row is written in the same transaction as each set and each clear.
- Who may write:
  - `user` scope: only that user. Actor user id = `getSessionUserId(res) ?? x-actor-user-id`; it must equal `scopeId`, otherwise `projects/preference-forbidden`.
  - Other scopes: the actor's permissions (`x-actor-permissions`, comma-separated) include `settings.edit`, **or** the caller holds the service scope `projects.platform.manage`. Otherwise `projects/preference-forbidden`.
  - A write at a narrower scope than an existing **locked** row of the same key that applies to the same context fails with `projects/preference-locked`. The check uses the target scope's ancestors: a project write checks the organization row and the project's lead team row; a team write checks the organization row; a user write checks the organization row and, when `projectId` is given, the project row.
  - `locked: true` may be set only on `organization` and `team` scopes (else `projects/preference-scope-invalid`).
- After a successful set or clear, bump the organization's guidance version, using a new exported `bumpGuidanceVersion(organizationId)` in the guidance repository that wraps the existing private `bumpVersion` in its own transaction.

### Reads

- `GET …/preferences?projectId&teamIds&userId&keys` returns resolved values for those keys, or for all of them.
- `GET …/preferences/definitions` returns the catalog without functions: `{ key, description, scopes, group, label, enforced, agentVisible, agentLabel, requiresFeature, default, jsonSchema }`, where `jsonSchema` = `z.toJSONSchema(schema)`.
- `guidance_resolve` (API `resolve()` in `guidance.service.ts`) adds `preferences: ResolvedPreference[]`, with only `agentVisible` definitions resolved for the request's `projectId` (no `userId`).

### MCP

- `guidance_resolve` text result starts with the settings line (`guidance/runtime-text.md` §1). Items whose definition has `requiresFeature` set to a feature that `getFeatures()` reports off are dropped.
- New tool `preferences_resolve` (`guidance/tools.md` §Phase 01), full profile only.
- When the guidance version advanced and no slug changed, append `Settings updated: call guidance_resolve to read them.` (`guidance/runtime-text.md` §4).

## Agent-facing text

- `guidance/tools.md` §"Phase 01: preferences".
- `guidance/errors.md` rows marked 01.
- `guidance/runtime-text.md` §1 and §4.

## Child briefs

| Brief | What                                                                                                          | Files                                                                                                            | Worker                     |
| ----- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 01a   | Schema: `revision`, `PreferenceAudit`, migration, SDK types for `user` scope, revision, expectedRevision      | `preference.prisma`, migration, `sdk/src/types/preferences.ts`, `apps/api/src/platform/ids.ts`                   | Gemini                     |
| 01b   | SDK definition metadata, the catalog, resolver `userId`, `preferences` in the guidance resolve result schema  | `sdk/src/preferences/*`, `sdk/src/types/guidance.ts`                                                             | Gemini                     |
| 01c   | API: permissions, concurrency, locks, audit, version bump, definitions route, preferences in guidance resolve | `apps/api/src/modules/preferences/*`, `guidance.repository.ts`, `guidance.service.ts`, `errors.ts`, SDK resource | **Sonnet** (authorization) |
| 01d   | MCP: settings line, `preferences_resolve`, settings-updated line                                              | `mcp/src/guidance-tools.ts`, new `mcp/src/preference-tools.ts`, `mcp/src/tool-policy.ts`, `mcp/src/server.ts`    | Gemini                     |

## Done when (phase)

- All child briefs are accepted.
- The SDK, API and MCP tests named in the child briefs pass.
- The MCP typecheck is clean.
- A test proves: a user value beats a project value; an organization lock beats a user value; a write with a stale `expectedRevision` fails; another user's personal value cannot be written; every set and clear leaves one audit row.

## Not in this phase

Profiles, edition locks, extension-registered definitions (Phase 16). Enforcement of delegation keys (Phase 06). Usage keys' behaviour (Phase 08). Settings UI (Phase 12).
