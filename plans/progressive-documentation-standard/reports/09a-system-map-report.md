---
brief: 09a-system-map
status: complete
result: The Docs hub shows a System map of every readable Application with parts, purpose, depth, dependencies, a diagram and end-to-end workflows, backed by GET /docs/system-map.
worker:
  harness: claude-code
  account: not exposed
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-14T22:40:00Z
ended: 2026-11-14T22:55:00Z
attempt: 1
---

# Phase 9a report: System map

## Confirm first

| Check | Observed |
| ----- | -------- |
| How the API decides readable Projects | `projects.list` returns every tenant Project; per-Project reading is the Team rule in `docs-team-authorization.ts#docsTeamAuthorization` (`resolveIssueTeamIdentity`, `projectTeam` rows, `canReadTeamIssue`, flag `projects_issue_team_required`). I added `organizationDocsTeamAuthorization` there, which applies the same rule to all Projects (no second rule). |
| Phase 4 cross-Project relations | `software.service#relate` accepts `toProject`, stores one `SoftwareEntityRelation` row with FK ids and no project check on the row; `listRelations` returns the other end's `projectId`. No reader-side masking existed, so the System map masks (`toEntityId: null`). |
| Docs hub structure | `src/app/(app)/docs/page.tsx` renders `DocsHubData` in Suspense. Read the Next.js layouts/pages and Server and Client Components guides' file names; the change is one more server component in Suspense. |
| Diagram from data | Yes: `docs-exhibit.tsx#DocsExhibit` with `diagram.flow` (`flowDiagramSchema`). Used. |

Initial `git status`: others' uncommitted edits in delivery, docs/index.ts, sdk/src/types.ts, docs.known*; none of my files had prior edits. Untouched.

## Outcome

Complete. `GET /v1/organizations/:organizationId/docs/system-map` returns `projects.system-map`; `projects.software.systemMap(orgId)` calls it; the Docs hub renders the System map above the Project blocks. Entities of unreadable Projects are never loaded; a relation into one has `toEntityId: null`.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types/software.ts` | `systemMapSchema`, `SystemMap` |
| `sdk/src/resources/software.ts` | `systemMap(organizationId)` |
| `sdk/src/resources/software.test.ts` | transport test |
| `apps/api/src/modules/software/software.system-map.ts` | the read (limits 200 / 50 / 2000) |
| `apps/api/src/modules/software/software.repository.ts` | `listSystemMap*` queries |
| `apps/api/src/modules/software/__tests__/software.system-map.test.ts` | 5 tests |
| `apps/api/src/modules/docs/docs.routes.ts`, `docs.controller.ts` | `createOrganizationDocsRouter`, `systemMap` |
| `src/features/docs/system-map.ts`, `components/system-map.tsx`, `system-map-data.tsx` + 2 tests | page section |
| `src/app/(app)/docs/page.tsx` | mounts `SystemMapData` above the hub |

## How it works now

1. `docs.routes.ts#createOrganizationDocsRouter` runs `organizationDocsTeamAuthorization`, which puts the readable Project ids in `res.locals` (unset when Team access is not enforced).
2. `docs.controller.ts#systemMap` passes them to `software.system-map.ts#systemMap`.
3. It lists readable Projects, their Applications, walks children (depth 6) for service/package/worker parts, loads relations from those entities, overview pages (purpose unless stub or stale) and workflow pages (participants `entityKey` resolved to owning Application; two or more Applications means end-to-end).
4. `SystemMapData` fetches; `SystemMapView` renders groups, relation table with definition tooltips, `diagram.flow` of Application-to-Application relations, workflows. First file to read: `software.system-map.ts`.

## Contracts added or changed

`systemMapSchema`, `SystemMap` (SDK); `software.systemMap`; route `GET /v1/organizations/:organizationId/docs/system-map`; exports `organizationDocsTeamAuthorization`, `createOrganizationDocsRouter`.

## Decisions taken and deviations

- A relation to a readable entity that is not a shown Application or part is omitted (the contract carries no name for it).
- `endToEndWorkflows[].applications` holds Application names.
- Truncation also sets when the 5000-row traversal cap or the depth cap is hit by the cap, not by depth.

## Verification

| Command | Result | Status |
| ------- | ------ | ------ |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs-team-authorization.test.ts src/modules/software` | 56 passed, 6 skipped (integration) | observed |
| `pnpm --filter @876/projects exec vitest run src/types src/resources/software.test.ts` | 118 passed | observed |
| `pnpm exec vitest run src/features/docs` | 141 passed | observed |
| docs routes tests + `src/http` | docs routes pass; 2 failures in `client-compatibility.test.ts` (MCP-build message text), not in my files | observed |
| `pnpm exec eslint` on changed files | clean | observed |
| tsc for root, sdk, api | types not checked on this host | not run |

## Out-of-scope edits

- `apps/api/src/modules/docs/docs-team-authorization.ts` and its test: the readable-Projects rule had to live next to the existing Team rule.
- `apps/api/src/http/routes.ts`: mounts the organization Docs router.

## Not done

- Column headers `From`, `Relation`, `To` and the notices `System map is unavailable` are not in the guidance: TODO(guidance): table column headers and System map error notice.
- Depth is shown as the raw value (`stub`, `outline`, `documented`) with the definition as tooltip.

## Notes for the orchestrator

`docs/index.ts` needed no edit (`export *` from routes). The integration test for the repository queries was not run (no DB used).
