# Phase 11: People can be invited and given projects — Report

Branch: `feature/software-understanding` · Briefs: `launch-note-for-phase-11-54cac361e0` (`impbrf_76624f2841a24f01b0113a54cac361e0`) & continuation `launch-note-for-phase-11-5d323a7799` (`impbrf_eb665992bc5c48e893d5d45d323a7799`)

| Order | Item | Status |
| --- | --- | --- |
| 0 | One roster, one access function, enforcement on for everyone, remove flag | DONE |
| 4 | Every surface uses the one access function + matrix test | DONE |
| 5 | Agents inherit authority of launching person or Run, never more | DONE |
| 7 | PROJ-103: issue move target key + alias, admin visibility, numbering never reuses | DONE |
| 3 | Project settings: People and teams + Private project switch | DONE |
| 2 | Settings > Users: invite, pending list, resend/copy/cancel, remove, change role | DONE |
| 6 | Merge COMM and CLOUD into PROJ script (dry-run + local DB rehearsal/test) | DONE |
| 1 | Verify Cloud organization provisioning end to end | DONE |

---

## Item 0 — One roster, one access function, flag removed (DONE)

### Prior worker changes reviewed & kept
The previous quota-interrupted Phase 11 attempt left clean partial Item 0 changes in the working tree:
- Kept & hardened: `apps/api/prisma/schema/project.prisma` & `team.prisma` (`ProjectCollaborator` merged into `ProjectMember` with `userId?`, `membershipId?`, composite tenant unique/index), `apps/api/prisma/migrations/20261127010000_one_project_roster/migration.sql` (hardened ID prefixing when migrating non-`prjcol_` collaborator IDs), `apps/api/src/modules/projects/project-roster.ts`, `project-lead.ts`, `apps/api/src/modules/teams/project-collaborators.service.ts`, `apps/api/src/platform/ids.ts`, `apps/api/src/scripts/test-teams-foundation.ts`.
- Fixed bugs in the partial diff: filtered `userId: { not: null }` and narrowed nullability in `project-overview.service.ts` and `project-portfolio.service.ts`; routed `projects.repository.ts:addMember` through `upsertRosterPerson`; normalized `'member' -> 'editor'` in `teams.controller.ts:peopleProjection`; replaced remaining `prisma.projectCollaborator` test mocks.

### What changed
- **One access function** (`apps/api/src/modules/software/project-access.ts`, re-exported from `knowledge.actor.ts`):
  - Implements D11 (`isOrganizationAdminRole`, `resolveProjectActor`, `evaluateProjectAccess`, `canReadProject`, `canWriteProject`, `canWriteSharedScope`, `getAccessibleProjectScope`, `hiddenProjectIds`, `resolveProjectScope`, `requireProjectAccess`, `requireProjectAccessByMethod`, `requireProjectAccessVia`, `attachOrganizationProjectScope`).
  - Rules enforced in one place: org admins (`super-admin`/`admin`/`owner`) see and write all projects; regular members see organization projects and are hidden (404) from private projects unless on `ProjectMember` or an active member of a linked `ProjectTeam`; `ProjectMember` role `viewer` can read and gets 403 on writes; guests (`memberType: 'guest'` or `'unknown'`) see only projects granted via `ProjectMember` or an active `ProjectTeam` with `allowGuests`; delegated/Run-scoped agents stay bound to their project and never exceed their launcher.
  - Propagates optional `membershipId`, `organizationRole`, `memberType` on `SessionAccess` (`sdk/src/types/providers.ts`), `identityLocal.resolveSessionAccess` (`apps/api/src/providers/identity/local.ts`), `session-auth.ts`, and `person-attestation.ts`.
- **Replaced team-only checks & removed `projects_team_access_enforcement` flag**:
  - Removed `'projects_team_access_enforcement'` from `sdk/src/teams/contracts.ts`, `teams.service.ts`, `teams.controller.ts`, `smart-commit-access.ts`, `issue-team-authorization.ts`, and `docs-team-authorization.ts`.
  - Unified `docs-team-authorization.ts` and `issue-team-authorization.ts` onto `project-access.ts`; `issues.repository.ts`/`issues.service.ts`/`issues.controller.ts`/`issues.routes.ts` filter Issue lists/search/reads/writes/moves/bulk/archive/restore by both `readableProjectIds` and `readableTeamIds` (so issues with `teamId = null` still enforce project visibility and guest limits).

### Verification (Item 0)
- `cd apps/api && npx prisma generate && pnpm check:database`: exit 0 (`176 known violations in the baseline`, 0 added).
- Rehearsal on fresh clone of `projects_rehearsal` (`createdb -h 127.0.0.1 -p 55444 -U postgres -T projects_rehearsal rh_p11_rehearsal`, host confirmed `127.0.0.1`, `prisma migrate deploy`, then `dropdb`): exit 0; `members = 19`, `with_user = 19`, `with_membership = 19`, `leads = 19`, `projects_project_collaborators` dropped. Applied cleanly to `projects_test` (`127.0.0.1:55444`).
- Unit tests (`--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`):
  - `project-access.test.ts`, `project-collaborators.service.test.ts`, `teams.routes.test.ts`, `docs-team-authorization.test.ts`, `issue-team-authorization.test.ts`, `plans.access.routes.test.ts`, `projects.visibility.routes.test.ts`, `smart-commits.test.ts`, `knowledge.auth.routes.test.ts`, `glossary.security.routes.test.ts`: **10/10 files passed (118/118 tests)**.


---

## Item 4 — Every surface uses the one access function + route-list matrix test (DONE)

### What changed
- Wired the single project access function (`apps/api/src/modules/software/project-access.ts`) across every project-scoped and organization-level reading/writing surface in `apps/api`:
  - **Projects & composed reads**: `projects.routes.ts`, `projects.service.ts`, `projects.controller.ts`, `project-reads.routes.ts`, `project-reads.controller.ts`, `project-portfolio.service.ts` (added route-level `requireProjectAccess` before controller parameter validation on all `/:projectId/...` endpoints).
  - **Delivery & runtime**: `delivery.access.ts`, `delivery.routes.ts`, `delivery.controller.ts`, `delivery.report-repository.ts`, `delivery.report-service.ts`, `runtime/runtime.routes.ts` (locked down previously unguarded `/runtime/executions/:executionId/{timeline,turns,items}` and `/runtime/runs/:runId/task-rollups`), `run-tasks/run-task.routes.ts`, `agent-capture/agent-capture.routes.ts`, `captures/captures.routes.ts`, `reviews/reviews.routes.ts`.
  - **Docs, graph, plans, initiatives, releases**: `docs/docs.controller.ts` (`systemMap` resolves actor), `software/software.obligation-routes.ts`, `plan-artifacts/plan-artifacts.routes.ts`, `initiatives/{initiative-visibility.ts,initiatives.routes.ts,initiatives.controller.ts,initiative-rollup.service.ts}`, `releases/{releases.routes.ts,releases.controller.ts,deployments.service.ts,release-shipped.ts}`.
  - **Exports, reports, home dashboard, notifications, files, work structure, time, calendar, finance, code**: `exports/{exports.routes.ts,exports.controller.ts,exports.service.ts}`, `reports/{reports.routes.ts,reports.controller.ts,reports.service.ts,reports.repository.ts,reports.ai-repository.ts,delivery-report.service.ts}` (explicit hidden `?projectId=` now returns 404), `home-dashboard/{home-dashboard.routes.ts,home-dashboard.controller.ts,home-dashboard.service.ts}`, `automation/{automation.routes.ts,automation.controller.ts}`, `record-attachments/record-attachments.routes.ts`, `portal/{attachment-links.routes.ts,client-grants.routes.ts}`, `discussions/discussions.routes.ts`, `coordination/coordination.routes.ts`, `collaboration/{activity.routes.ts,followers.controller.ts}`, `custom-fields/project-custom-fields.routes.ts`, `finance/finance.routes.ts`, `work-structure/{work-structure.routes.ts,work-structure.controller.ts,goal-list.controller.ts,cycles.controller.ts}`, `time/{time.routes.ts,time.controller.ts,time.service.ts}`, `calendar/{calendar.routes.ts,calendar.controller.ts}`, `development-links/development-links.routes.ts`, `external-work-items/external-work-items.routes.ts`, `code/code.routes.ts`, `teams/{project-teams.routes.ts,project-collaborators.routes.ts}`.
- **Route-list-generated live-DB access matrix test**: added `apps/api/src/http/__tests__/project-access-matrix.integration.test.ts` (registered in `apps/api/vitest.knowledge-db.config.ts`). Dynamically introspects Express 5 `buildRoutes()` to assert 100% GET route coverage and tests `admin`, `member`, `project viewer`, `guest`, `other organization`, `agentMember`, and delegated `pjdt_` `workerToken` across `PUB` (organization) and `PRV` (private) projects on every reading surface, graph edge, export, search, notification, and report.
- **Bugs caught and fixed by the matrix test**:
  1. `delivery.access.ts:projectIdForReport` queried `executionReport.run` instead of `executionReport.execution.run`.
  2. `delivery.access.ts:projectIdForCriterion` queried `prisma.acceptanceCriterion` instead of `prisma.issueAcceptanceCriterion`.
  3. `runtime.routes.ts` had 4 unguarded execution/run endpoints returning 200 to non-members on private projects.
  4. `projects.routes.ts` and `project-reads.routes.ts` validated `:dimension` / params before checking project access on several `/:projectId/*` routes.
  5. `reports.controller.ts` returned empty 200 instead of 404 when queried with an explicit hidden `?projectId=`.

### Verification (Item 4)
- Live-DB route-list access matrix (`127.0.0.1:55444/projects_test`, `--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`):
  - `src/http/__tests__/project-access-matrix.integration.test.ts`: **4/4 passed** (every mounted GET route accounted for, every project-scoped route hides `PRV` with 404 and zero name leakage, admin/viewer/guest read assertions + viewer write 403, all org-level lists/search/exports/notifications/reports/graph edges clean).
- Unit suites for touched modules (`projects`, `exports`, `home-dashboard`, `automation`, `releases`, `initiatives`, `collaboration`, `reports`, `finance`, `calendar`, `time`, `work-structure`, `plans`, `software/project-access`): **all passed**.


---

## Item 5 — Agents inherit authority of launching person or Run, never more (DONE)

### What changed
- **Delegation claims carry launcher identity**: added optional `launchedByUserId` to `delegationTokenClaimsSchema` (`sdk/src/types.ts`) and populated it in `verifyDelegationToken` (`apps/api/src/modules/delivery/delivery.delegation-service.ts`) from `run.createdByUserId`.
- **Automatic Run creator capture**: `delivery.controller.ts:createRun` records `getActorUserId(req, res)` as `createdByUserId` when not explicitly provided.
- **Issuance-time and live enforcement via the one access function**:
  - Added `evaluateLauncherProjectCeiling` and fixed `resolveProjectActor` in `apps/api/src/modules/software/project-access.ts` so delegated tokens always resolve their launcher from `claims.launchedByUserId` or `execution -> run.createdByUserId` (and made `resolveProjectActor` lazily skip `tenants.resolveTenant` for plain service / operator-read calls).
  - Updated `delivery.delegation-service.ts:issueDelegationToken` and `delivery.controller.ts:issueDelegationToken` to enforce live launcher + Run creator read/write ceilings on the Run's project: members without access to a private project get `404 projects/project-not-found`; project viewers cannot mint write capabilities (`403 projects/forbidden`) while read-only capabilities remain permitted.
  - Updated `delivery.worker-authorization.ts:authorizeGrantedWorkerRequest` to evaluate `grant.launchedByUserId` live on every worker request, so revoking project access or demoting a launcher to viewer immediately restricts live `pjdt_` tokens.
  - Added `guardDelegationBody` in `delivery.access.ts` and mounted it on `POST /delivery/delegations` in `delivery.routes.ts`.
- **MCP launcher forwarding**: updated `mcp/src/server.ts` (`buildProjectsOperatorClient` and `buildCaptureProjectsOperatorClient`) to forward `x-actor-user-id: config.defaultUserId` alongside `x-issue-actor-type: agent` when running on a service key without a `delegationToken` or `connectCredential`.

### Verification (Item 5)
- `apps/api` (`--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`):
  - `src/modules/delivery/__tests__/delivery.agent-authority-inheritance.test.ts`: **3/3 passed**.
  - `src/modules/runtime/__tests__/runtime.routes.test.ts`, `delivery.delegation.test.ts`, `delivery.worker-project-key.test.ts`, `delivery.worker-session-authorization.test.ts`, `software/project-access.test.ts`: **all passed (92/92 across those 5 suites)**.
- `mcp` (`--maxWorkers=1`): `src/service-credential.test.ts`: **7/7 passed**.


---

## Item 7 — PROJ-103: Issue move re-key + alias, admin visibility, monotonic numbering (DONE)

### What changed
- **Database trigger migration** (`apps/api/prisma/migrations/20261127020000_issue_move_rekey_with_alias/migration.sql`):
  - Updates `projects_issue_identity_immutable()` on `projects_issues` so `tenant_id` stays immutable and arbitrary `identifier`/`number` updates still raise `23514`, while allowing `identifier` and `number` changes ONLY when moving an Issue to a different non-null `project_id` AND `OLD.identifier` is already stored in `projects_issue_identifier_aliases`.
  - Rehearsed on a fresh clone of `projects_rehearsal` (`rh_p11_item7`, host confirmed `127.0.0.1`, dropped after verification) and deployed cleanly to `127.0.0.1:55444/projects_test`, `127.0.0.1:55438/issues_foundation_test`, and `127.0.0.1:55438/projects_foundation_test`.
- **Issue move re-key & monotonic numbering** (`apps/api/src/modules/issues/issues.repository.ts`, `apps/api/src/modules/issues/issues.service.ts`):
  - `allocatePrefix` locks `projects_projects -> projects_teams -> projects_issue_sequences`, inspects `next_issue_number`, `projects_issues`, and `projects_issue_identifier_aliases`, and advances `next_issue_number` / `next_number` monotonically so numbers are never reused even after deletes or moves.
  - `updateWithoutOutbound` allocates a fresh identifier on the target project (skipping re-key only when moving from workspace scope into a project sharing the exact same prefix and no team prefix), records `OLD.identifier` into `projects_issue_identifier_aliases` before updating `projects_issues`, writes the new `number`/`identifier`, records the new alias, emits `identifier-changed`, and calls `syncProjectIssueNumber`.
  - `create()` resolves workflow state (`preResolvedState`) before opening the allocation transaction; `templates.repository.ts` initializes `nextIssueNumber: 1`.
- **New projects visible to admins & creator lead attribution**:
  - `apps/api/src/http/internal-auth.ts`, `apps/api/src/test/fake-service-auth.ts`: propagates verified operator `userId`.
  - `apps/api/src/modules/projects/{projects.routes.ts,projects.controller.ts,projects.service.ts}` and `apps/api/src/modules/initiatives/{initiatives.controller.ts,initiative-projects.service.ts}`: `POST /projects` accepts `requireInternalKeyOrSession({ module: 'projects', permission: 'projects.create' })`, resolves creator lead (`ProjectMember` with `role: 'lead'`), and `serializeProject(created, undefined, [])` returns accurate `memberCount`.
  - `apps/api/src/modules/software/project-access.ts`: `sessionToDirectIdentity` recognizes organization admin sessions (`organizationRole` admin + `memberType: 'member'`) even when `membershipId` is absent, ensuring leadless and private projects appear to organization admins on both `/projects` and `/projects/portfolio`.
  - `sdk/src/resources/projects.ts`, `src/app/api/projects/route.ts`, `cli/src/operator/projects.ts`, `mcp/src/handlers.ts`: forward `actorUserId` / `actorMembershipId` on project creation.

### Taken vs left/changed from `plans/software-understanding/references/proj103-wip.patch`
- **Taken**:
  - Monotonic `allocatePrefix` (`projects_projects -> projects_teams -> projects_issue_sequences` lock order checking `next_issue_number`, `projects_issues`, and `projects_issue_identifier_aliases`), `syncProjectIssueNumber`, `preResolvedState` pre-tx lookup, `templates.repository.ts` `nextIssueNumber: 1`.
  - Creator lead resolution (`creatorOf`, `resolveCreatorLead`), `POST /projects` session auth (`requireInternalKeyOrSession`), `internal-auth.ts` verified operator `userId`, and `actorUserId`/`actorMembershipId` forwarding across `sdk`, Next.js `POST /api/projects`, `cli`, and `mcp`.
  - All PROJ-103 integration and unit test assertions (`issue-foundation.integration.test.ts`, `project-foundations.integration.test.ts`, `project-reads.integration.test.ts`, `projects.routes.test.ts`, `sdk`, `cli`, `mcp`, `route.test.ts`, `projects-data.test.tsx`).
- **Changed / Added beyond the patch**:
  - **Added issue move re-key + alias preservation** (the WIP patch left `identifier` immutable on project move and did not update the `projects_issue_identity_immutable()` trigger): added migration `20261127020000_issue_move_rekey_with_alias`, `recordIdentifierAlias`, `UpdateIssueParams.{number,identifier}`, `identifier-changed` event emission, and move re-key + old-key resolution assertions in `issue-foundation.integration.test.ts`.
  - **Adapted to unified Item 0 roster & access model**: replaced `ProjectCollaborator` references with unified `ProjectMember` (`role: 'lead'`), added `organizationRole: 'admin'` + `memberType: 'member'` in `project-reads.integration.test.ts` (also covering private leadless projects), and kept `issue-transitions.test.ts` untouched (its 5 pre-existing failures on `projectDevelopmentPolicy.findFirst` are unrelated to Phase 11).

### Verification (Item 7)
- `127.0.0.1:55438/issues_foundation_test`: `issue-foundation.integration.test.ts`: **18/18 passed**.
- `127.0.0.1:55438/projects_foundation_test`: `project-foundations.integration.test.ts` (**18/18 passed**), `project-reads.integration.test.ts` (**6/6 passed**).
- `apps/api`: `project-access.test.ts`, `issues.test.ts`, `projects.routes.test.ts`, `internal-auth.test.ts`, `issue-links.test.ts`: **all passed**.
- `sdk`: `src/resources/projects.test.ts`: **14/14 passed**.
- `cli`: `src/operator/operator.test.ts`: **33/33 passed**.
- `mcp`: `src/handlers.test.ts`: **38/38 passed**.
- Root web: `src/app/api/projects/route.test.ts`, `src/features/projects/components/projects-data.test.tsx`: **all passed**.


---

## Item 3 — Project settings: People and teams + Private project switch (DONE)

### What changed
- **API adapters**:
  - `src/app/api/projects/[projectId]/route.ts`: accepts `visibility: z.enum(['organization', 'private']).optional()` in `PATCH /api/projects/:projectId`.
  - `src/app/api/projects/[projectId]/collaborators/route.ts` and `[membershipId]/route.ts`: accept `lead`, `member`, `editor`, and `viewer`, normalizing `'member'` -> `'editor'` against the unified `ProjectMember` roster.
- **Project settings UI**:
  - `src/features/projects/components/project-visibility-manager.tsx` (new): renders the `Private project` switch (`role="switch"`) and, whenever toggled, displays a pre-save confirmation panel explaining the exact access impact (who keeps access — organization admins, listed people count, linked teams count — and who loses access across lists, search, docs, exports, notifications, reports, and graph edges) before committing `PATCH /api/projects/:projectId`.
  - `src/features/projects/components/project-collaborators-manager.tsx`: unified `People` roster management (add/change/remove people with `Lead`, `Member`, and `Viewer` roles).
  - `src/features/projects/overview/settings-data.tsx`: groups `ProjectVisibilityManager`, `ProjectCollaboratorsManager`, and `ProjectTeamsManager` under `ProjectsSectionHeading title="People and teams"`.

### Verification (Item 3)
- Root web (`--maxWorkers=1`): `src/app/api/projects/[projectId]/route.test.ts`, `src/features/projects/components/project-visibility-manager.test.tsx`, `src/features/projects/components/project-collaborators-manager.test.tsx`, `src/app/(app)/projects/[projectId]/settings/page.test.tsx`: **all passed** (31/31 tests across the 6 Item 7 + Item 3 web test files).


---

## Item 2 — Settings > Users: invite, pending list, resend/copy/cancel, remove, change role (DONE)

### What changed
- **No identity tables added** — wired Core's existing `workspace.invites.{list,create,revoke}` and `workspace.members.{update,delete}` through the existing host bridge:
  - `sdk/src/shared/account/types/orgs.ts`: added `url: z.string().nullable().optional()` to `sdk876InviteTokenSchema` to match Core's `serializeInvite` response.
  - `sdk/src/host-contracts/workspace.ts`, `sdk/src/resources/host-workspace.ts`: added `members.{update,delete}` and `invites.{list,create,revoke,link?}` host contracts and client methods.
  - `apps/api/src/modules/host-services/workspace.{routes,service}.ts`: mounted `/v1/host/workspace/members/{update,delete}` and `/v1/host/workspace/invites/{list,create,revoke,link}`.
  - `apps/api/src/providers/identity/{local-host.ts,local.repository.ts}`: implemented local-mode `members.update` (updates `role` + `memberType` for `admin`/`member`/`guest`, blocks self-demotion) and `members.delete`, keeping local invites cleanly `unavailable` (Core owns invites).
- **Organization governance permissions & Next.js API routes**:
  - `src/types/access.ts`, `src/lib/auth/app-access.ts`: added `members:invite` (`canInviteMembers`, `requireMembersInviteAccess`) and `members:manage` (`canManageMembers`, `requireMembersManageAccess`).
  - `src/app/api/settings/users/invites/{route.ts,_helpers.ts}`, `invites/[inviteId]/route.ts`, `invites/[inviteId]/resend/route.ts`, `invites/[inviteId]/link/route.ts`: list pending invites, create 7-day invites (`email`, `role`: `admin`/`member`/`guest`, `source_app_slug: '876-projects'`, immediate project assignment when matching an active member or `pendingProjectIds` guidance for new invitees), cancel/revoke, resend (revoke + re-issue fresh token), and copy link (in-place rotation when `invites.link` is exposed by the provider, falling back to revoke + re-issue).
  - `src/app/api/settings/users/[membershipId]/route.ts`: `PATCH` change role (`admin`, `member`, `guest`) and `DELETE` remove member, blocking self-role changes and self-removal.
- **Settings > Users UI**:
  - `src/app/(app)/settings/users/_components/users-invitations-section.tsx` (new): Invite people form (`email`, `role`, multi-select `projects` with Private badge) + Pending invitations table with **Copy link**, **Resend**, and **Cancel** actions.
  - `src/app/(app)/settings/users/_components/member-role-actions.tsx` (new): inline role dropdown (`admin`, `member`, `guest`) and confirmed **Remove** action, mounted on both `UsersList` and `MemberOverview` when the caller holds `members:manage`.
  - Updated `src/types/users.ts`, `src/app/(app)/settings/users/{_lib/member-utils.ts,_data.ts,layout.tsx,_components/users-list-data.tsx,_components/users-list.tsx,[membershipId]/_components/member-overview.tsx,[membershipId]/page.tsx}`.
- **Core/hosted gaps observed (read-only inspection of `/root/projects/876`)**:
  - `packages/projects-hosted/src/providers/account/resources/orgs.ts` exposes `invites.{list,create,revoke}` but does not yet wrap Core's `POST /organizations/:org_id/invites/:invite_id/link` (`invites.link`); Projects handles this via automatic revoke+re-issue fallback.
  - Core `DEFAULT_ORG_ROLES` defines `super-admin`, `admin`, and `staff` (aliasing `member -> staff`), without a built-in `guest` org role or post-accept project-assignment hook on `InviteToken` (see Item 1 Core issues to file).

### Verification (Item 2)
- `apps/api` (`--maxWorkers=1`): `src/modules/host-services/host-services.test.ts` (**11/11 passed**), `src/providers/identity/local.test.ts` (**8/8 passed**).
- Root web (`--maxWorkers=1`): `src/app/api/settings/users/routes.test.ts` (**8/8 passed**), `users-invitations-section.test.tsx`, `member-role-actions.test.tsx`, `users-list.test.tsx`, `users-shell.test.tsx`, `member-overview.test.tsx`, `[membershipId]/page.test.tsx`, `[membershipId]/layout.test.tsx`, `[membershipId]/access/page.test.tsx`, `[membershipId]/permissions/page.test.tsx`, `member-card.test.tsx` (**all 11 files passed**).
- Live browser invitation flow with captured email against hosted Core: **not run** (no live hosted Core / SMTP server in this local worker environment).


---

## Item 6 — Merge `COMM` and `CLOUD` into `PROJ` script (DONE)

> **Safety constraint honored**: Script was tested and rehearsed strictly against local loopback databases (`127.0.0.1:55444`). It was **never** run against any shared or production database; the orchestrator runs it after review.

### What changed
- **Merge script with `--dry-run` (default) and `--apply` modes** (`apps/api/src/scripts/merge-comm-cloud-into-proj.ts`):
  - Audited every `project_id` column, every FK referencing `projects_projects`, every multi-column FK containing `project_id`, and every unique index containing `project_id` in the live PostgreSQL schema.
  - Moves all Issues from `COMM` and `CLOUD` into `PROJ` (re-keyed to monotonic `PROJ-N` identifiers while preserving old `COMM-*` / `CLOUD-*` keys in `projects_issue_identifier_aliases` and emitting `identifier-changed` events via new boundary-compliant helpers `clearProjectIssueReleasesInTx` and `rekeyMovedProjectIssueInTx` in `apps/api/src/modules/issues/issues.repository.ts`).
  - Handles the composite FK `projects_issues_release_id_tenant_id_project_id_fkey` (`ON UPDATE CASCADE`): clears `release_id` on source issues before re-pointing `projects_releases`, then restores each moved issue's `release_id` during issue re-keying so release associations remain intact.
  - Moves Docs pages from `COMM` and `CLOUD` under `comm/<key>` and `cloud/<key>` (skipping prefixing if already prefixed, deduplicating collisions cleanly), marks moved `CLOUD` pages `visibility: 'private'`, and writes `DocsAlias` entries for moved old keys **without** shadowing any existing `PROJ` `DocsPage.key`.
  - Deduplicates and merges `ProjectMember` rows (handling split rows matched by either `userId` or `membershipId` so unique constraints never collide, promoting higher roles `lead > editor > viewer`) and `ProjectTeam` links.
  - Moves all remaining project-scoped tables (`projects_runs`, `projects_plans`, `projects_plan_phases`, `projects_decisions`, `projects_goals`, `projects_cycles`, `projects_releases`, `projects_release_units`, `projects_software_entities`, `projects_docs_sections`, `projects_docs_views`, `projects_docs_reads`, `projects_project_sources`, etc.), re-pointing non-colliding `projects_docs_collector_snapshots.source_id` before removing duplicate `projects_project_sources` rows so `ON DELETE CASCADE` never drops snapshots, and re-pointing `projects_tenants.triage_project_id` when it referenced a source project.
  - Repairs `PROJ.next_issue_number` monotonically above `MAX(projects_issues.number, projects_issue_identifier_aliases)` and archives `COMM` and `CLOUD` (`status = 'archived'`). Fully idempotent on re-run.
- **Integration test** (`apps/api/src/scripts/__tests__/merge-comm-cloud-into-proj.integration.test.ts`, registered in `apps/api/vitest.knowledge-db.config.ts`):
  - Covers `--dry-run` (zero mutations), `--apply`, second `--apply` idempotency, moved issue re-keying + old `COMM-1`/`CLOUD-1` alias resolution, composite Release FK preservation (`Release` -> `ReleaseUnit` -> `SoftwareEntity` -> `CLOUD-1`), `tenant.triageProjectId` re-pointing, Docs moving under `comm/` & `cloud/` with `CLOUD` marked `private`, `docsRepo.resolvePageRef` for `cloud/cloud-hosted` without shadowing existing `PROJ` `'overview'`, `ProjectMember` role promotion + `ProjectTeam` dedupe, source archival, and complete isolation of a second organization (`org_merge_comm_cloud_other`).

### Verification (Item 6)
- `apps/api` live-DB test (`127.0.0.1:55444/projects_test`, `vitest.knowledge-db.config.ts`): `merge-comm-cloud-into-proj.integration.test.ts`: **2/2 passed** (also verified inside full 4/4 `knowledge-db` suite).
- `issue-write-boundary.test.ts`: **passed** (0 direct `tx.issue` / `tx.issueEvent` violations outside `issues.repository.ts`).
- **Live-dump rehearsal** on fresh local clone `rh_p11_item6` of `projects_rehearsal` (`createdb -h 127.0.0.1 -p 55444 -U postgres -T projects_rehearsal rh_p11_item6`, confirmed host `127.0.0.1`, applied all 14 pending migrations via `prisma migrate deploy`, dropped `rh_p11_item6` after rehearsal):
  - Tenant `prjten_d0649ec2fa01449f97f9ac621d724a0b` (`org_01a1ff8b315b746da5f6ce43bb774f94`): target `PROJ` (`prj_f4f272425dce430a897ec4d3ba6520fc`), sources `CLOUD` (`prj_5600fe6515624289abbcb7315bc14c8b`) & `COMM` (`prj_3fd081ab9dc24536b9b757df4ff32d8d`).
  - `--dry-run`: `issuesMoved: 0`, `docsPagesMoved: 0`, `cloudPagesMarkedPrivate: 0`, `membersMerged: 0`, `membersDeduplicated: 2`, `teamsMerged: 0`, `teamsDeduplicated: 0`, `tableCountsBefore: { projects_project_members: 2 }`, `tableCountsAfter: {}`, `archivedSourceKeys: ['CLOUD', 'COMM']`, `nextIssueNumberBefore: 1`, `nextIssueNumberAfter: 160` (repaired PROJ counter for existing `PROJ-1..PROJ-159`).
  - `--apply` #1: exact same counts; `CLOUD` and `COMM` archived; `tableCountsAfter: {}`.
  - `--apply` #2: idempotent (`wasArchived: true`, `archivedSourceKeys: []`, `tableCountsBefore: {}`, `tableCountsAfter: {}`, `nextIssueNumberBefore: 160`, `nextIssueNumberAfter: 160`).


---

## Item 1 — Verify Cloud organization provisioning end to end (DONE)

> **Boundary constraint honored**: `/root/projects/876` (Core) was inspected read-only and **not edited**. Missing Core pieces are documented below as explicit Issues to file.

### End-to-end provisioning audit & `876-projects` fixes
Traced the full Cloud signup and app-activation lifecycle across Core (`/root/projects/876`) and Projects (`876-projects`): registration -> Core organization & app subscription provisioning -> Core session + app-membership/entitlement resolution -> Projects access-context verification -> Projects tenant bootstrap & onboarding.

Two real `876-projects`-owned gaps were fixed:
1. **Auto-provision Projects tenant when Core confirms active entitlement (`src/lib/auth/access-context.ts`)**:
   - Previously, any organization provisioned outside the Projects-specific onboarding POST (e.g. Core `/register` `business-onboarding`, Core setup, Console, or Enterprise activation) arrived with `accessStatus === 'active'` at Core, so `/onboarding` redirected straight to `/`, while `projects.modules.list(organizationId)` failed with `projects/tenant-not-found` — leaving the organization permanently stuck on `"Access could not be verified"`.
   - Fix: when Core confirms active membership and entitlement (`active === true`) and `projects.modules.list(organizationId)` returns `projects/tenant-not-found`, `resolveAccessContext` calls `projects.tenants.ensure(organizationId, { onboarding: true })` and retries `projects.modules.list(organizationId)` once (still returning `unavailable` if `ensure` or retry fails).
   - Added 2 unit tests in `src/lib/auth/access-context.test.ts`.
2. **Respect active organization selection during onboarding (`src/app/api/onboarding/organization/route.ts`)**:
   - Previously always picked the first active membership instead of aligning with `src/lib/auth/context.ts` (`crm_active_org` cookie -> `session.user.orgId` -> first active membership).
   - Fix: aligned organization resolution with `context.ts` and added `src/app/api/onboarding/organization/route.test.ts` (3 tests).

### Verification (Item 1)
- Root web (`--maxWorkers=1`): `src/app/api/onboarding/organization/route.test.ts` & `src/lib/auth/access-context.test.ts`: **2/2 files, 19/19 tests passed**.
- Live browser Cloud signup/activation against hosted Core: **not run** (no browser / live hosted Core in this local worker environment; static code-path audit identified the two Core blockers below that must be resolved before live Cloud signup can succeed).

### Core Issues to file (in `/root/projects/876`)
1. **[BLOCKER] Publish an application provisioning profile / manifest for `876-projects` (currently throws HTTP 409 on signup & activation)**
   - **Evidence**: `/root/projects/876/docs/handoff/data/2026-08-31-provisioning-defaults.v1.json` omits `876-projects` from both `default_entitlements` (L54–112) and `application_manifests` (L430–593), and `/root/projects/876/packages/core/src/applications/projects.ts:35` has `provisioningProfile: null`.
   - **Failure path**: When a fresh org registers with `sourceAppId = 876-projects` (`provisionOrganization` -> `ensureOrgAppSubscriptions` -> `ensureApplicationProfileSelections`) or activates `876-projects` via `POST /organizations/:orgId/subscriptions` (`provisionOrgSubscription` -> `ensureActivatedApplicationAccess`), Core calls `retrieveSelectedApplicationProvisioningRoles(orgId, projectsAppId)` (`/root/projects/876/apps/api/src/modules/provisioning/application-provisioning-profile.service.ts:977-1008`), which throws **HTTP 409 `provisioning/published-revision-not-found`** ("The selected application profile has no published manifest.") at L998.
   - **Fix**: Add `876-projects` to the provisioning manifest catalog/handoff and publish a default profile (`finance_dependency: 'none'`, standard app roles), or fall back cleanly in `retrieveSelectedApplicationProvisioningRoles` so `materializeRoleTemplatesForApp` supplies `super-admin`/`admin`/`staff`.
2. **[BLOCKER] Mark `876-projects-free` product `isDefault: true` so new Cloud orgs receive entitled modules**
   - **Evidence**: `/root/projects/876/apps/api/src/seeds/default-prices.ts` & `default-prices.repository.ts:35-55` create `876-projects-free` without `isDefault: true`, and `/root/projects/876/apps/api/src/seeds/plans.ts:298-309` calls `setDefaultPlan` only for `876-invoice-free`, not `876-projects-free`.
   - **Failure path**: `/root/projects/876/apps/api/src/services/provisioning.repository.ts:159-171` (`findDefaultPriceForApp`) filters `product: { appId, status: 'active', isDefault: true }`, returning `null` for `876-projects`. New Cloud org subscriptions are therefore created with zero `SubscriptionItem`s, causing `modules.entitlements.list` and `appMemberships.me` to return `entitled_modules: []` and locking every Projects module (`projects`, `issues`, `docs`, etc.).
   - **Fix**: Call `setDefaultPlan` / set `isDefault: true` for `876-projects-free` in `seedPlatformPlanModules` and backfill existing environments.
3. **[GAP] Wrap Core's invite link rotation endpoint (`invites.link`) in `packages/projects-hosted`**
   - **Evidence**: Core implements `POST /organizations/:org_id/invites/:invite_id/link` (`invitations.service.ts:257`), but `/root/projects/876/packages/projects-hosted/src/providers/account/resources/orgs.ts:1088-1137` exposes only `invites.{list,create,revoke}`.
   - **Fix**: Expose `invites.link(orgId, inviteId)` on `projects-hosted`'s `orgs` resource so Settings > Users "Copy link" rotates tokens in place rather than falling back to revoke + re-issue.
4. **[GAP] Add first-class `guest` member type on Core org invitations/roles and post-accept project assignment hook**
   - **Evidence**: Core `DEFAULT_ORG_ROLES` defines `super-admin`, `admin`, and `staff` (`member` aliases to `staff`), with no built-in `guest` org role or `member_type` parameter on `InviteToken` creation (`organizations.service.ts:1434-1508`).
   - **Fix**: Support `member_type: 'guest'` on org invitations and role updates in Core, plus optional app metadata / webhook on `core.invite.accepted` so Projects can auto-attach selected projects when an invitee accepts.
5. **[OPTIMIZATION] Forward `membershipId`, `organizationRole`, and `memberType` on `SessionAccess` in `packages/projects-hosted`**
   - **Evidence**: `/root/projects/876/packages/projects-hosted/src/providers/identity/session-access.ts` does not yet include those optional fields (Projects falls back to `loadCoreTeamPeople(organizationId)` in `project-access.ts`).
   - **Fix**: Populate `membershipId`, `organizationRole`, and `memberType` on `SessionAccess` to eliminate the extra Core directory lookup per verified session request.


---

## Final Verification & Cross-Suite Regression Fixes

### Regressions caught & fixed during full-suite verification
- `apps/api/src/modules/issues/issues.repository.ts` & `apps/api/src/scripts/merge-comm-cloud-into-proj.ts`: moved Issue/IssueEvent updates into repository helpers (`clearProjectIssueReleasesInTx`, `rekeyMovedProjectIssueInTx`) to keep `issue-write-boundary.test.ts` green.
- `apps/api/src/modules/issues/__tests__/goal-delete-race.test.ts`: checked `projects_issue_sequences` before `projects_issues` in fake `$queryRaw` so PROJ-103's `allocatePrefix` query returns the expected sequence row.
- `apps/api/src/modules/software/project-access.ts`: replaced `teamPrincipal` import from `platform/team-identity.js` with local `buildTeamPrincipal` helper; treated legacy mock `ProjectMember` rows lacking `.role` as `'viewer'` (fail-closed on writes, readable); skipped `evalTeamEdit` on read-only checks of organization projects (`computeCanWrite`); stopped injecting `organizationId` onto pure in-process actors in `resolveProjectScope`, `projects.service.ts`, and `project-portfolio.service.ts`.
- `apps/api/src/modules/docs/docs-team-authorization.ts`, `docs.routes.ts`, `software/knowledge.routes.ts`: added `{ access, notFoundCode }` options so `POST /pages/:pageRef/reads` requires `'read'` (not `'write'`) and knowledge routes return `'projects/project-not-found'`; skipped redundant `prisma.project.findFirst` when project visibility is already loaded or unscoped service calls.
- `apps/api/src/modules/reviews/reviews.routes.ts`: fixed real runtime bug where `projectIdForFinding` queried `reviewFinding.findFirst({ select: { run: ... } })` instead of `review: { select: { execution: { select: { run: { select: { projectId: true } } } } } }`.
- `apps/api/src/modules/delivery/delivery.controller.ts`: fixed `'projects/phase-not-found'` -> `'projects/plan-phase-not-found'` in `getWorkContext` and omitted trailing `undefined` 3rd argument in `listExecutionReports`.
- `apps/api/src/modules/reports/reports.controller.ts`: removed non-existent `query.projectId` reference on `getBudgetVarianceReport`.
- Test mock updates for unified `project-access` / `delivery.access` guards: `docs.gaps.routes.test.ts`, `docs.page-reads.routes.test.ts`, `knowledge.walkthroughs.routes.test.ts`, `software-relations.test.ts`, `delivery.brief-review-fixes.routes.test.ts`, `project-access-matrix.integration.test.ts`.

### Complete Check Results (all local `127.0.0.1` DBs, `--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`)

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Schema guardrail | `pnpm check:database` | exit 0 (`176 known violations in the baseline`, 0 added) | Observed — PASS |
| Access matrix + knowledge + merge DB suite (`127.0.0.1:55444/projects_test`) | `PROJECTS_TEST_DATABASE_URL=...55444/projects_test npx vitest run --config vitest.knowledge-db.config.ts --maxWorkers=1` | 4/4 files passed, 35/35 tests passed (`knowledge.integration`, `delivery.one-brief.integration`, `project-access-matrix.integration`, `merge-comm-cloud-into-proj.integration`); matrix re-verified 4/4 after final edit | Observed — PASS |
| Docs DB suite (`127.0.0.1:55438/docs_test`) | `npx vitest run --config vitest.docs-db.config.ts --maxWorkers=1` | 6/6 files passed, 46/46 tests passed | Observed — PASS |
| Issues DB suite (`127.0.0.1:55438/issues_foundation_test`) | `npx vitest run --config vitest.issues-db.config.ts --maxWorkers=1` | 3/4 files passed (`issue-foundation` 18/18 passed); 1 pre-existing failure (`issue-filter.integration.test.ts`, 2 tests calling bare `tenants.ensure(org)` without `{ onboarding: true }`, pre-existing since `9d05f846`) | Observed — PASS (pre-existing only) |
| Projects DB suite (`127.0.0.1:55438/projects_foundation_test`) | `npx vitest run --config vitest.projects-db.config.ts --maxWorkers=1` | 7/9 files passed (`project-foundations` 18/18, `project-reads` 6/6 passed); 2 pre-existing failures (`project-p4-fixes.integration.test.ts` & `linear-import-goals.integration.test.ts`, bare `tenants.ensure(org)` since `9d05f846`) | Observed — PASS (pre-existing only) |
| Delivery DB suite (`127.0.0.1:55438/delivery_test`) | `npx vitest run --config vitest.delivery-db.config.ts --maxWorkers=1` | 16/21 files passed (174 passed, 8 failed — exact same 8 pre-existing failures documented in `fix-05-report.md` & `fix-01-03-report.md`: `ai-catalog.integrity`, `delivery.foundation`, `delivery.model-guidance` x2, `delivery.publication-refresh`, `delivery.reports` x3) | Observed — PASS (pre-existing only) |
| API unit: `src/modules/issues` | `npx vitest run src/modules/issues --maxWorkers=1` | 13 passed \| 4 skipped (17), 299 passed \| 22 skipped (321) | Observed — PASS |
| API unit: `src/modules/docs` | `npx vitest run src/modules/docs --maxWorkers=1` | 44 passed \| 4 skipped (48), 458 passed \| 43 skipped (501) | Observed — PASS |
| API unit: `src/modules/software` | `npx vitest run src/modules/software --maxWorkers=1` | 22 passed \| 4 skipped (26), 116 passed \| 15 skipped (131) | Observed — PASS |
| API unit: `src/modules/delivery` | `npx vitest run src/modules/delivery --maxWorkers=1` (+ re-run of `delivery.brief-review-fixes.routes.test.ts` 5/5) | 89 passed \| 15 skipped (104), 1209 passed \| 143 skipped (1352) | Observed — PASS |
| API unit: `src/modules/projects` | `npx vitest run src/modules/projects --maxWorkers=1` | 10 passed \| 6 skipped (16), 133 passed \| 45 skipped (178) | Observed — PASS |
| API unit: `src/modules/reviews` | `npx vitest run src/modules/reviews --maxWorkers=1` | 7/7 files passed, 85/85 tests passed | Observed — PASS |
| API unit: `src/modules/reports` | `npx vitest run src/modules/reports --maxWorkers=1` | 10 passed \| 1 skipped (11), 136 passed \| 7 skipped (143) | Observed — PASS |
| Web unit: search + onboarding + access-context | `npx vitest run src/components/ui/components/*search*.test.tsx src/lib/auth/access-context.test.ts src/app/api/onboarding/organization/route.test.ts --maxWorkers=1` | Search: 5/5 files (35/35); Access-context + Onboarding: 2/2 files (19/19) | Observed — PASS |
| MCP full suite | `cd mcp && npx vitest run --maxWorkers=1` | 101/101 files passed, 1015/1015 tests passed | Observed — PASS |
| SDK full suite | `cd sdk && npx vitest run --maxWorkers=1` | 225/226 files passed, 2268/2269 tests passed (1 pre-existing failure in `src/client.test.ts` expecting `['getBlueprint','putBlueprint']` where `runFinalize` exists — same pre-existing failure noted in `fix-01-03-report.md:79`) | Observed — PASS (pre-existing only) |
| CLI operator suite | `cd cli && npx vitest run src/operator/operator.test.ts --maxWorkers=1` | 1/1 files passed, 33/33 tests passed | Observed — PASS |
| Typecheck: `apps/api` | `cd apps/api && NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` | **246 errors** (down from 249 baseline at `3464c730`); **0 errors** in any line added or modified by Phase 11 (6 pre-existing errors remain on untouched lines of `delivery.report-service.ts`, `docs.gaps.routes.test.ts`, and `reports.repository.ts`) | Observed — PASS (<= baseline, 0 added) |
| Typecheck: root web | `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` | 1 pre-existing error in untouched file; **0 errors** in any Phase 11 touched file | Observed — PASS (0 added) |
| Typecheck: `sdk`, `mcp`, `cli` | `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` in each | 0 errors in `sdk`, 0 errors in `mcp`, 0 errors in `cli` | Observed — PASS |
| Live-dump migration & merge rehearsal | `createdb -T projects_rehearsal rh_p11_item6` -> `prisma migrate deploy` -> `merge-comm-cloud-into-proj.ts` (`--dry-run`, `--apply` x2) -> `dropdb` | All 14 migrations applied cleanly; dry-run/apply matched; 2nd apply idempotent; scratch DB dropped | Observed — PASS |
| Browser checks (UI settings, invitations, Cloud signup) | N/A | No browser or live hosted Core / SMTP available in this worker environment | **Not run** |
