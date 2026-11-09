---
brief: 12a-settings-ui
status: complete
result: Preference settings UI implemented across organization, project, and personal surfaces with SDK actor headers and API mutation route.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T22:13:06Z
ended: 2026-11-09T22:28:30Z
attempt: 1
---

# Phase 12a report: Settings pages for preferences

## Outcome

Complete. Three settings surfaces are now available for preference configuration: organization settings at `/settings/agents`, personal settings at `/settings/personal-agents`, and project settings on the project settings page. Each surface resolves effective preference values, indicates the winning source and lock status via `sourceLabel`, and renders controls determined by JSON schema (select, switch, number input, text input, textarea). Authorized users can submit mutations or reset overrides back to inherited values through POST `/api/preferences/[key]`. The SDK `preferences.set` and `preferences.clear` methods now forward actor authentication headers (`x-actor-user-id` and `x-actor-permissions`). All required unit, component, and route tests pass.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/resources/preferences.ts` | Added `PreferenceActorOptions` sending `x-actor-user-id` and `x-actor-permissions` on `set` and `clear`. Exported `PreferenceDefinitionSummary`. |
| `sdk/src/resources/preferences.test.ts` | Unit tests for actor header forwarding in `set` and `clear`. |
| `src/features/preferences/source-label.ts` | Implemented `sourceLabel` returning canonical labels for each source and appending ` · locked`. |
| `src/features/preferences/source-label.test.ts` | Unit tests for all sources and lock suffix formatting. |
| `src/features/preferences/preference-row.tsx` | Implemented row component with schema-based controls, disabled state for locked/unauthorized rows, source indicator, and reset button. |
| `src/features/preferences/preference-form.tsx` | Implemented server component grouping scoped preference definitions under Planning, Writing, Delegation, Usage, and Live view headings. |
| `src/features/preferences/preference-form.test.tsx` | Component tests verifying scope filtering, control types, locked row disabling, and reset button visibility. |
| `src/app/api/preferences/[key]/route.ts` | API route handling form POST submissions for `set` and `clear` with actor validation and error redirects. |
| `src/app/api/preferences/[key]/route.test.ts` | Route handler unit tests for personal vs organization permissions, actor option passing, and error redirects. |
| `src/app/(app)/settings/_lib/settings-nav.ts` | Registered `Agents` in Personal and `Agents & planning` in Organization groups. |
| `src/app/(app)/settings/_lib/settings-nav.test.ts` | Updated expected available navigation items to include new routes. |
| `src/app/(app)/settings/agents/page.tsx` | Organization settings page for agents & planning with error banner and preference form. |
| `src/app/(app)/settings/agents/page.test.tsx` | Route tests for `/settings/agents`. |
| `src/app/(app)/settings/personal-agents/page.tsx` | Personal settings page for agents with error banner and preference form. |
| `src/app/(app)/settings/personal-agents/page.test.tsx` | Route tests for `/settings/personal-agents`. |
| `src/app/(app)/projects/[projectId]/settings/page.tsx` | Added `Agents & planning` section with project scope and error notice. |
| `src/app/(app)/projects/[projectId]/settings/page.test.tsx` | Route tests for project settings section. |

## Contracts added or changed

- SDK: `client.preferences.set(org, key, input, options?: PreferenceActorOptions)` and `client.preferences.clear(org, key, input, options?: PreferenceActorOptions)` supporting `{ actorUserId?: string; actorPermissions?: string[] }`.
- SDK: Exported type `PreferenceDefinitionSummary` and interface `PreferenceActorOptions`.
- HTTP endpoint: `POST /api/preferences/[key]` accepting form data with `scopeType`, `scopeId`, `value`, `expectedRevision`, `projectId`, `action`, and `returnTo`.

## Decisions taken and deviations

- `src/app/(app)/settings/_lib/settings-nav.test.ts` was updated alongside `src/app/(app)/settings/_lib/settings-nav.ts` to include `/settings/personal-agents` and `/settings/agents` in the list of available routes expected by the test suite.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm exec vitest run src/features/preferences src/app/api/preferences` | 3 test files passed (18 tests) | Observed |
| `pnpm --filter @876/projects exec vitest run src/resources` | 68 test files passed (385 tests) | Observed |
| `pnpm exec vitest run src/app/(app)/settings/_lib` | 4 test files passed (22 tests) | Observed |
| `pnpm exec vitest run src/app/(app)/settings/agents src/app/(app)/settings/personal-agents "src/app/(app)/projects/[projectId]/settings"` | 3 test files passed (6 tests) | Observed |
| `pnpm exec prettier --write ...` | Formatted all modified and added files | Observed |
| `pnpm exec eslint ...` | 0 errors, 0 warnings across all touched files | Observed |
| Web types typecheck (`tsc --noEmit`) | Not run | Host limits: types not checked on this host (Shared rules §4) |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

none

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
F01 — `POST /api/preferences/[key]` does not itself check that `scopeId` for organization, team or project scope belongs to the caller's organization; the Projects API (01c) enforces tenant and permission · suggestion · security · cause: implementation. Required fix: none now; add an explicit check if the route is ever called without the API behind it.
Checks: `vitest run src/features/preferences` (web) — 2 files, 12 passed — observed; `vitest run src/resources/preferences.test.ts` (sdk) — 3 passed — observed; Next types and build — not run (host limit)
