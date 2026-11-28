**Verdict: FIXED, WITH ONE OPEN DECISION; THE API TYPECHECK DIDN'T RUN (host busy).** Every Blocker (B-1 to B-5) and Should fix (S-1 to S-6) from the earlier review checks out against the code and is now fixed, with a regression test for each. S-7 (migration checksum) needs a decision from the orchestrator before merge; see S-7. Check results are under Checks.

The review half came from an earlier run of this brief that couldn't write files. I checked each of its findings against the code before fixing it. All of them held. Two needed correcting:
- S-7 said the migration's `CASE` is "almost a no-op". It isn't. It runs on exactly the rows that matter.
- S-3 said to drop the fast path. It turned out to be needed (see S-3 below).

The working tree is shared with a PROJ-180 worker, which has uncommitted edits in `harness-sessions/` and `runtime/`. Those aren't mine, and the typecheck below includes them.

## Findings and fixes

### Blockers

**B-1 Shared-scope read failed open.** Confirmed.
- Before: `canReadSharedScope` returned true for a missing actor and for an agent with no launcher, and an undefined `memberType` counted as a member.
- Fix in `apps/api/src/modules/software/project-access.ts`:
  - Moved below the imports.
  - Returns false for a missing, denied or delegated actor.
  - An agent recurses into its launcher, so an agent with no launcher gets false.
  - A plain service (including operator-read) gets true.
  - Everyone else needs `memberType === 'member'`.
- Callers: every production caller passes an actor from `resolveProjectActor`, or the cached actor that `attachOrganizationProjectScope` sets. Exports and the home dashboard read it through `actorFromRequest`, and both routes mount `attachOrganizationProjectScope`. So resolved members are never locked out.
- Test: `review-11-core-access.test.ts`, "B-1: shared records are readable only by plain services and resolved active members".

**B-2 Shared-scope write failed open for an agent with no launcher.** Confirmed.
- Fix: `canWriteSharedScope` resolves the actor and its launcher, then requires `canReadSharedScope` before the every-project write check. An agent with no launcher, a guest, or an unresolved person is refused.
- Test: "B-2: an agent with no launcher cannot write shared records, even with only organization projects".

**B-3 A missing member type counted as a member.** Confirmed.
- Before: `actor.memberType ?? 'member'`, and the directory skip rule ignored `userId`.
- Fix:
  - The default is now `'unknown'`.
  - `ensureDirectoryIdentity` skips the directory only for actors that name no person (`namesPerson`).
  - In `evaluateResolvedProjectAccess`, the precomputed scope-set check now runs before the service branch, so a service carrying `readableProjectIds` is held to them.
- Test: "B-3: a service actor naming an unknown user is resolved through the directory and fails closed".

**B-4 The agent-session lookup wasn't scoped to the tenant.** Confirmed.
- Fix in `resolveAgentLauncher`:
  - The query is now `where: { tenantId, id }`, with no `?.findFirst` guard.
  - An explicit `x-876-agent-session` that isn't found in this tenant, or a null tenant, returns a denied launcher whatever launcher headers were sent.
  - The cross-tenant branch is gone, because the scoped query can't return another tenant's row.
  - The two copies of the denied launcher are now one local `deniedLauncher()`.
- Test: "B-4: an explicit x-876-agent-session not in this tenant fails closed even with launcher headers". The S9 mock now honours `where.tenantId`.

**B-5 Team-only rows failed open for a non-admin with no Team principal.** Confirmed in cycles (list and `guardCycle`), exports and the home dashboard.
- Fix: a new `readableTeamIdsFor(actor)` in `project-access.ts` returns:
  - `undefined` (no team filter) only for plain services and effective admins;
  - the principal's readable teams otherwise;
  - `[]` when there's no principal.
- It's used in `cycles.controller.ts`, `exports.service.ts`, `home-dashboard.service.ts` and `issue-team-authorization.ts`.
- `guardCycle` now refuses a team-only cycle to a non-admin with no principal.
- Test: "B-5: a non-admin with no Team principal reads no team-only rows".

### Should fix

**S-1 Test-shaped code in `project-access.ts`.** Fixed.
- `evaluateResolvedProjectAccess` makes one `projectMember.findMany` for the project. The `findFirst` and `null` branches and the `row.projectId` post-filter are gone.
- The `prisma.projectTeam ?` and `?.findMany` guards are gone, in both places.
- `ensureDirectoryIdentity` looks up `tenant.organizationId` unconditionally and denies when it's missing. The "pure unit test mock" `member` fallback is gone.
- `resolveProjectScope` uses `project.visibility`. `ProjectRow.visibility` is always a string, so the invented `'organization'` visibility for plain services is gone too.
- `evaluateLauncherProjectCeiling` lost its own service shortcut; the one access function gives the same answer.
- Test mocks changed rather than production code: B-1 roster `findMany` and S9 execution `findFirst`.
- Tests: "S-1: a person with no organization and no tenant row is denied, never a member" and "S-1: roster access reads one findMany for the project and takes the strongest valid role".

**S-2 Roster role ranking lived in the wrong file.** Fixed.
- `validRosterRole` and `strongestRosterRole` now live in `apps/api/src/modules/projects/project-roster.ts`, ranked by the order of `PROJECT_ROSTER_ROLES` (strongest first).
- Both `evaluateResolvedProjectAccess` and `getAccessibleProjectScope` use them. `ROSTER_ROLE_RANK` and `pickStrongestValidRosterRole` are deleted, and so is the dead `passPreloadedRoster`.
- Test: "S-2: roster roles rank by PROJECT_ROSTER_ROLES order".

**S-3 The `attachOrganizationProjectScope` fast path repeated the actor rules.** Fixed.
- The header-by-header `isBareService` is gone. The middleware now calls `resolveProjectActor` first, and attaches an unrestricted scope without a tenant lookup when `isPlainService(actor)`.
- The fast path is needed. Without it, every plain-service request does a tenant lookup. With the fast path removed, 8 route tests in `agent-session.routes`, `imports.params.routes` and `linear-import.routes` returned 500, because they don't stub tenants.

**S-4 Lists were filtered after the query.** Fixed. The scope now goes into the query.
- A new `ProjectListScope`, `projectListWhere(scope)` and `requestProjectListScope(req, res)` in `project-access.ts`.
- Initiative projects (`listProjects` and `reorderProjects`):
  - `initiative-projects.repository.listLinks` takes `readableProjectIds`.
  - `countLinks` gives a real scoped `totalCount`, which replaces the earlier page-length value. `hasMore` and the cursor are computed on the scoped query.
- Custom-module records:
  - `custom-modules.repository` `buildRecordWhere` takes `listScope`, so `countRecords` and `listRecords` agree.
  - The controller no longer overwrites `totalCount` with the page length.
- Import jobs:
  - `imports.repository.listJobs` applies the scope before `take`.
  - `has_more: false` is the existing contract at HEAD (newest N jobs), so it's unchanged.
- Agent sessions:
  - `agent-session.service.list` takes `readableProjectIds` and prunes the tree, at every depth, before `parentId` and `limit` are applied.
  - The controller's `filterSessionsByScope` is gone.
- Left as they are: `listModules`, the dashboard widgets, automation rules, captures, decision references and time-entry export. Each is an unpaginated full list, so filtering after the query changes no count or cursor.
- Test: "S-4: list scopes filter in the query". Existing route suites cover the controllers.

**S-5 The merge script deleted data.** Fixed in `apps/api/src/scripts/merge-comm-cloud-into-proj.ts`.
- Colliding `projects_docs_baselines` are no longer deleted, which used to cascade `DocsBaselineEntry`. A colliding tag is renamed `<sourcekey>:<tag>`, with `-2`, `-3`… if needed. Rows are ordered by id, the same scheme the script already uses for error annotation codes.
- Entries move with the generic `project_id` table loop.
- A second run finds no source rows, so nothing is renamed twice.
- Test: `merge-comm-cloud-into-proj.integration.test.ts` adds PROJ and COMM baselines both tagged `v1`, with an entry on COMM's. After apply, COMM's baseline is `comm:v1` on PROJ and its entry survives. After the second run, both tags are unchanged.
- Nit: the remaining dedup deletes (aliases, collector snapshots, publication batches, custom field values) keep the target's row on a conflict.

**S-6 Duplicated helpers.** Fixed in the files this review touches.
- `isPlainService(actor)` replaces 8 copies across these files:
  - `project-access.ts` (in `ensureDirectoryIdentity`, `getAccessibleProjectScope`, `resolveProjectScope`, `requireProjectAccess` and the middleware);
  - `delivery.access.ts` (2 copies);
  - `work-structure.routes.ts`;
  - `reviews.routes.ts`.
- `effectiveTeamPrincipal` and `isEffectiveAdmin` replace the local copies in `issue-team-authorization.ts`, `cycles.controller.ts`, `work-structure.routes.ts`, `exports.service.ts` and `home-dashboard.service.ts`.
- `sendAccessFailure(res, error)` replaces the `SessionIdentityUnavailable` / `TeamOperationError` catch blocks in:
  - `project-access.ts`, `calendar`, `captures` (controller and routes), `custom-modules`, `delivery.access`, `imports`, `initiatives`, `issue-team-authorization`, `reactions`, `reviews.routes`, `time` and `work-structure.routes`.
  - Imports left unused are removed.
- Not done: `docs/docs-team-authorization.ts` still has its own `isPlainService` and invented-visibility branch. It's unchanged since HEAD and outside this diff, so it should be its own issue. `teams.controller.ts` keeps its catch blocks, which also mark group-sync failures.

### S-7 Migration `20261127010000_one_project_roster` — needs a decision

- The edit is correct, and it isn't a no-op:
  - The earlier statement sets `membership_id` only on lead rows.
  - So the collaborator `UPDATE` matches exactly the lead rows, and the committed version overwrites a lead with the collaborator's role. That's a real downgrade.
  - The `CASE` keeps the lead. On live data it's safe: one `UPDATE` that never lowers a lead.
- The risk is real: the local test database `127.0.0.1:55444/projects_test` already applied the committed version.
  - Recorded checksum: `d7c313a0…`, which is the HEAD file's hash.
  - The working-tree file hashes to `0e996653…`.
  - Any database that applied it will report a modified migration. The shared database wasn't checked, because that needs `.env` credentials.
- My recommendation is the default unless you decide otherwise:
  1. Revert the edit to the committed file, so checksums match everywhere.
  2. Add a new migration that restores `role = 'lead'` on roster rows matching `projects_projects.lead_user_id` / `lead_membership_id`. It's idempotent and repairs databases that already applied the downgrading version.

I didn't make this change, because it changes migration history.

### Nits (unchanged, for the owner)
- A service key sending `x-actor-user-id` is restricted in `actorFromRequest` but stays a plain service in `resolveProjectActor` (step 6).
- A delegated worker with no launcher keeps write access on its project (`evaluateResolvedProjectAccess`). That's consistent with a service-minted token, but it should be recorded as a Decision.
- Pre-existing Prettier drift in 11 of the touched files at HEAD. I formatted only the files that were clean at HEAD.

## Checks

Every heavy command ran through `eight76 heavy`, one at a time, with `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`. Vitest ran with `--maxWorkers=1`. `U=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`.

1. **Unit suites: passed, 27 files, 527 tests.**
   - Command: `eight76 heavy --class test --key projects-api:unit -- pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 <files>`.
   - Files: `review-11-core-access.test.ts`, `review-11-route-access.test.ts`, `project-access.test.ts` and the 24 module suites the earlier report lists.
   - No baseline: an earlier run was meant as one, but it was admitted only after I'd started editing, so it reflects mixed code.
   - That run surfaced the mock-only `findMany` and `execution` assumptions, plus the 8 route 500s from dropping the S-3 fast path. Both are now fixed.
2. **Merge integration: passed, 2/2.**
   - Command: `PROJECTS_DATABASE_URL=$U PROJECTS_DIRECT_DATABASE_URL=$U PROJECTS_TEST_DATABASE_URL=$U PROJECTS_KNOWLEDGE_DB_TESTS=1 eight76 heavy --class test --key projects-api:matrix -- pnpm --filter @876/projects-api exec vitest run -c vitest.knowledge-db.config.ts --maxWorkers=1 src/scripts/__tests__/merge-comm-cloud-into-proj.integration.test.ts`.
   - The new baseline assertions are included.
3. **Access matrix integration: first run 1 failed and 4 passed; after the fix, passed 5/5.**
   - Command: as in check 2, with `src/http/__tests__/project-access-matrix.integration.test.ts`.
   - The failure was initiative `total_count` `null` vs `1`. The earlier fix had faked it with the page length. It's now a real scoped `countLinks` query in `initiative-projects.service.listProjects`.
   - I also passed `initiatives.integration.test.ts` in that run, but `vitest.knowledge-db.config.ts` doesn't include it, so it didn't run.
4. **`pnpm check:database` (repo root): ok**, with 176 known violations in the baseline. Extension schemas weren't checked, because `PROJECTS_SCHEMA_EXTENSIONS_DIR` isn't set.
5. **API typecheck: not run (could-not-run-here: host busy).**
   - Command: `NODE_OPTIONS=--max-old-space-size=6144 eight76 heavy --class check --key projects-api:typecheck -- pnpm --filter @876/projects-api exec tsc --noEmit`.
   - Three attempts:
     - First: the queued process was killed (exit 144, no output).
     - Second and third: exit 75, `876-host-busy ... waited=1200s`. The holder was a billing-api vitest from another implementer on the same Run. `eight76 heavy` was never bypassed.
   - Every changed import and export was checked by hand. The vitest runs import every changed module, and the 527 unit tests and 5 matrix tests pass. Vitest doesn't typecheck, though, so type errors are still possible.
6. **Prettier: clean** on the files I changed that were clean at HEAD.
   - Command: `pnpm exec prettier --write` on `issue-team-authorization.ts`, `agent-session.service.ts`, `captures.controller.ts`, `time.controller.ts`, `initiative-projects.service.ts` and `review-11-core-access.test.ts`.
   - Not run on the 11 touched files that were already unformatted at HEAD, so unrelated code isn't reformatted.
7. **ESLint: not run.**
   - Command: `eight76 heavy --class check --key projects-api:lint-changed -- pnpm exec eslint --config eslint.config.mjs <changed files>`.
   - Result: `Heavy work stopped: heavy.status timed out` while queued behind `rev180-tsc2`.
8. **Fail-first evidence:** I wrote the new tests after the fixes, so I didn't see them fail against the old code. Each one asserts behaviour the old code demonstrably violated:
   - B-1: `canReadSharedScope(null)` returned `true`.
   - B-2: an agent with no launcher passed the write loop.
   - B-3: `memberType ?? 'member'`.
   - B-4: an unscoped lookup used the launcher header.
   - S-1: the mock fallback returned `member`.
   - The S-5 delete cascaded entries.

   I couldn't stash or check out the old code under the brief's no-Git-state rule.

## Left to do
- Rerun the API typecheck when the host frees up, and compare against the 246-error baseline at `5f507359`.
- Rerun ESLint on the changed files.
- S-7 decision: revert the migration edit and add a lead-repair migration (recommended), or keep the edit after confirming no shared or production database applied the committed version.
- File `docs/docs-team-authorization.ts` (duplicate `isPlainService` and invented visibility) as a separate issue.
- Done: `initiative-visibility.test.ts` and `review-11-core-access.test.ts` reran after the `countLinks` change and passed (2 files, 19 tests).
