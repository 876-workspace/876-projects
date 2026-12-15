# One resolved module state from the API feeds every surface

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Context

The API resolves modules in `apps/api/src/http/session-auth.ts:124-138`; the web resolves them separately in `src/lib/auth/access-context.ts:81` with `resolveProjectsModules(membership.entitled_modules, states)`.

## Decision

The pure resolver `resolveModuleStates()` lives in the SDK (`sdk/src/settings-catalog.ts`). The API is the only caller that supplies entitlements, overrides and capabilities. `GET /v1/organizations/:organizationId/modules` returns each state with `effective` and `reason`. The web's access context sets `modules` to the keys whose state is `effective`, and stops calling `resolveProjectsModules`. `resolveProjectsModules` is deleted.

## Rationale

One function, one input set, one answer for API guards, navigation, tabs, search, shortcuts and tiles.

## Alternatives considered

- Keep both and add a consistency test: still two code paths that drift.

## Consequences

The web makes the same single `projects.modules.list` call it makes today; no extra request. The Core membership's `entitled_modules` is no longer read by the web for modules (it is still read for status and permissions).
