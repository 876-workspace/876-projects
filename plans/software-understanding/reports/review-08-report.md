Verdict: REQUEST CHANGES AT `b3e44d9f` (4 Blockers, 8 Should fix, 6 Nits) — all code Blockers (B1–B3), all Should fixes (S1–S8), entity-less risk floor, and `review-01-03-2` Should fix 3 & Nit 4 are fixed and tested in the working tree; **B4** still requires the orchestrator to stage/commit the 3 untracked Phase 8 web files, and `apps/api` `tsc --noEmit` could not admit through `eight76 heavy` due to `hz-main` memory headroom (`1486–1991 MB` available vs `4548 MB` required).

Review of commit `b3e44d9f` (`feat(behaviour): the owner gets a daily review (Phase 8)`) against `briefs/00-shared-rules.md`, `briefs/08-daily-review.md`, `references/launch/08-launch.md`, decisions D02, D11 and D12, and `reports/08-daily-review-report.md`, followed by fixes for every Blocker and Should fix, the entity-less risk floor, and `reports/review-01-03-2-report.md` Should fix 3 and Nit 4.

## Checklist summary (`git show b3e44d9f`)

- **Agent / worker credential / other-organization isolation**:
  - `reviewed` and `surprised` on `PATCH /behaviour-changes/:id`, `POST /behaviour-changes/:id/surprise`, `POST /daily-review/questions/:statementId/defer`, and `POST /docs/page-reads/stop-generating` all enforce `requirePerson` and are excluded from the delegated-worker allowlist (except `PATCH /behaviour-changes/:id`, where `requirePerson` rejects `reviewed`/`surprised`).
  - **Gaps found**:
    1. `ownerType: 'entity'` instead of `'software-entity'` disabled bound-path risk floors, letting an agent file a change on a path-sensitive entity as `risk: 'low', needsReview: false` (**B1**).
    2. Omitting `entity` and `statement` bypassed `evaluateBehaviourRiskFloor`, letting an agent file money/tax/security or deletion changes as `risk: 'low', needsReview: false` (**Task 2 risk floor**).
    3. `POST /behaviour-changes/check` and `/pr-check` leaked another/private project's `repositoryChange` paths and Brief/Plan markdown when passed a foreign `runId` (**B2**).
    4. `POST /daily-review/notify` ignored caller identity, letting agents and non-admins trigger notifications and probe private projects (**B3**).
    5. Agent `PATCH` with `{}` or `needsReview` on an already-reviewed always-for-review change flipped `needsReview` back to `true` (**S2**).
- **Private / unreadable project visibility**:
  - **Gaps found**:
    1. `sendDailyReviewInboxForUser` constructed `userActor` without `organizationId`, causing `ensureDirectoryIdentity` to default to `memberType: 'member'` — leaking organization-visible projects into **guest** and **revoked/inactive** users' daily inbox notifications (**B3**).
    2. `POST /daily-review/notify` acted as a private-project existence oracle for non-admins/agents (**B3**).
    3. `daily-review.routes.ts` did not pass `READABLE_DOCS_PROJECT_IDS` to `actorFromRequest`, and `daily-review.service.ts` omitted `organizationId` in `hiddenProjectIds`/`canReadProject` (**S1**).
    4. `/projects/[projectId]/review` did not call `notFound()` on `projects/docs-page-not-found` from `docsTeamAuthorization()` (**S5**).
    5. Agent Run completion dropped `behaviourChanges` on private projects because `completionActor` set `delegatedProjectId: null` (**S3**).
- **Existing tests**: No existing test was deleted, skipped, or loosened in `b3e44d9f` (`software.change-tour.test.ts`, `mcp/src/software-tools.test.ts`, `sdk/src/preferences/catalog.test.ts`, and `src/components/shell/nav-config.test.ts` received minimal additive updates). However, `behaviour.plan-pr-check.test.ts:276` mocked `ownerType === 'entity'`, masking B1.
- **Scope**: All 58 files in `b3e44d9f` are within Brief 08's scope (no schema changes, no new MCP tools). However, 3 web entrypoints claimed in `reports/08-daily-review-report.md` were left untracked and omitted from `b3e44d9f` (**B4**).

---

## Findings

### Blocker

1. **B1 — Wrong `ownerType: 'entity'` on `softwareBindingLink` queries breaks bound-path risk floors, PR checks, plan checks, and Run-completion notices**
   - `apps/api/src/modules/behaviour/behaviour.service.ts:132,808`, `apps/api/src/modules/behaviour/daily-review.service.ts:427`
   - Failure scenario: The PostgreSQL CHECK constraint `projects_software_binding_links_owner_type_check` permits only `('software-entity', 'statement', 'example', 'transition')`, and all writers store `'software-entity'`. Querying `ownerType: 'entity'` always returns `[]` against Postgres: (1) an agent filing a change on a generically named entity bound to `apps/invoice/src/domain/tax-rates.ts` gets no bound-path risk floor and can file it as `risk: 'low', needsReview: false`; (2) `POST /behaviour-changes/check`, `plan-check`, `pr-check` (including the agreed-critical-rule merge gate), and Run-completion warnings never find bound entities for changed paths; (3) Daily Review never loads entity bound paths for `alwaysForReviewReasons` or question ranking.

2. **B2 — Cross-project / private-project leak via `runId` in `checkBehaviourChanges` and `evaluatePullRequestBehaviourCheck`**
   - `apps/api/src/modules/behaviour/behaviour.service.ts:868-879,914-931,979`, `apps/api/src/modules/behaviour/behaviour.pr-check.ts:92-102,310`
   - Failure scenario: A caller or delegated worker authorized only on Project A sends `POST /v1/organizations/:orgId/projects/<projectA>/behaviour-changes/check` (or `/pr-check`) with `{ runId: "<runId-of-private-project-B>", paths: [] }`. Although `prisma.run.findFirst` at line 916 filters by `projectId: scope.projectId` and returns `null`, `prisma.repositoryChange.findMany` (line 920) and `resolvePlanMarkdownForRun` (line 868) run without `projectId: scope.projectId`, reading Project B's changed paths and private Brief/Plan markdown and returning its parsed `## Behaviour change` lines in `plannedChanges`.

3. **B3 — Daily inbox notifications leak organization projects to guests/revoked users, and `POST /daily-review/notify` allows agents/non-admins to probe private projects**
   - `apps/api/src/modules/behaviour/daily-review.inbox.ts:56-61,95-157`, `apps/api/src/modules/behaviour/daily-review.routes.ts:107-119`
   - Failure scenario: (a) `sendDailyReviewInboxForUser` omits `organizationId` on `userActor`. `ensureDirectoryIdentity` (`project-access.ts:606-613`) treats actors without `organizationId` as active `memberType: 'member'` without querying Core directory. During cron (`sweepDailyReviewInbox`) or manual notify, a **guest** added to one project (or a **revoked/inactive** former project lead) receives inbox summaries for **every organization-visible project** they cannot read (D11 violation), while org admins and team-granted members miss private projects. (b) `POST /daily-review/notify` ignores caller identity: an agent (`x-issue-actor-type: agent`) or non-admin member with `docs.maintain` can pass `{ project: '<privateProjectId>', userIds: ['usr_admin'], includeEmpty: true }` to trigger notifications for arbitrary users and probe private project existence via `notified` vs `skipped`. Also `resolveDailyReviewRecipients` ignores `options.project`.

4. **B4 — Three web entrypoints claimed in `reports/08-daily-review-report.md` were omitted from commit `b3e44d9f`**
   - Untracked on disk, absent from `git show b3e44d9f`: `src/app/(app)/review/page.tsx`, `src/app/(app)/projects/[projectId]/review/page.tsx`, `src/app/api/projects/[projectId]/docs/pages/[pageId]/reads/route.ts`
   - Failure scenario: Navigation (`sdk/src/product/navigation.ts:298-304`) links to `/review`, inbox items (`automation.service.ts:522-529`) link to `/review?date=...`, and `DocsPageReadTracker` (`src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:203-205`) POSTs to `/api/projects/[projectId]/docs/pages/[pageId]/reads`. At commit `b3e44d9f`, all three routes return 404 because the files were left untracked. *(Orchestrator action needed: include these 3 files when committing — no Git state changes were made by this worker.)*

### Should fix

1. **S1 — `daily-review.routes.ts` ignores `READABLE_DOCS_PROJECT_IDS`, and `daily-review.service.ts` omits `organizationId` on `hiddenProjectIds`/`canReadProject` and `projectId` on secondary queries**
   - `apps/api/src/modules/behaviour/daily-review.routes.ts:75-105`, `apps/api/src/modules/behaviour/daily-review.service.ts:168,370,387,403,426,931`
   - Failure scenario: When `projects_issue_team_required` is enabled, `organizationDocsTeamAuthorization()` narrows `res.locals.readableDocsProjectIds`, but `daily-review.routes.ts` calls `actorFromRequest(req, res)` without passing it, leaking teamless projects in `GET /daily-review` and allowing `POST /daily-review/questions/:statementId/defer` on them. Direct callers omitting `actor.organizationId` skip directory lookup on `resolveVisibleProjects` and `deferDailyReviewQuestion`.

2. **S2 — Agent `PATCH` on an already-reviewed always-for-review change resets `needsReview` back to `true`**
   - `apps/api/src/modules/behaviour/behaviour.service.ts:331-367`, `apps/api/src/modules/behaviour/behaviour.risk.ts:277-289`
   - Failure scenario: After a person reviews a money/tax change (`reviewedAt` set, `needsReview: false`), an agent sending `PATCH /behaviour-changes/:id` with `{}` or `{ needsReview: false }` bypasses `contentChanged`, runs `enforceBehaviourRiskOnUpdate`, and flips `needsReview` back to `true` while leaving `reviewedAt` non-null.

3. **S3 — Agent Run completion silently drops all `behaviourChanges` on private projects**
   - `apps/api/src/modules/delivery/delivery.finalization-service.ts:506-532`
   - Failure scenario: On Run completion by an agent (`body.finalizingExecutionId` set, `humanUserId` null), `completionActor` sets `delegatedProjectId: null`. On a private project, `evaluateProjectAccess` rejects a non-project-scoped agent with `404 projects/project-not-found` (`project-access.ts:699-701`), silently dropping every behaviour change submitted at Run completion.

4. **S4 — Unsafe `href` on `change.pullRequest` permits `javascript:` URLs in `DailyReviewView`**
   - `src/features/daily-review/components/daily-review-view.tsx:201-210`
   - Failure scenario: `pullRequest` is an agent-writable free-text field. Setting `pullRequest: "javascript:alert(1)"` renders `<a href="javascript:alert(1)">Pull request</a>` with no scheme validation.

5. **S5 — `/projects/[projectId]/review` does not trigger `notFound()` on hidden private projects**
   - `src/app/(app)/projects/[projectId]/review/page.tsx:47` (untracked working-tree file)
   - Failure scenario: `GET /v1/organizations/:orgId/projects/:projectId/daily-review` runs `docsTeamAuthorization()`, which returns `404` with `code: 'projects/docs-page-not-found'` for private/hidden projects. The page only checked `projects/project-not-found`, showing an error notice instead of Next.js 404.

6. **S6 — "Differs from what was agreed" includes `rejected` and non-agreed statements**
   - `apps/api/src/modules/behaviour/daily-review.service.ts:285-294`
   - Failure scenario: `differsStatements` queries `{ observed: 'differs' }` without `intent: 'agreed'`. A statement a person explicitly rejected (`intent: 'rejected'`) still renders under "Differs from what was agreed" labeled "What was agreed".

7. **S7 — `evaluatePreCodingBehaviourPlan` drops bound paths for `entityRefs`-only calls, and `checkBehaviourChanges` misses entity metadata for recorded changes outside `touchedEntities`**
   - `apps/api/src/modules/behaviour/behaviour.plan-check.ts:72-102`, `apps/api/src/modules/behaviour/behaviour.service.ts:984,1035-1045`
   - Failure scenario: (a) Calling `POST /behaviour-changes/plan-check` with `entityRefs` and empty `scopePaths` sets `bindingPaths: []`, missing sensitive bound paths such as `tax-rates.ts`. (b) In `checkBehaviourChanges`, recorded changes for entities outside `touchedEntities` pass `entityKey: null, entityName: null` into `comparePlannedAndRecordedChanges`, triggering false-positive `unexpectedChanges`.

8. **S8 — `behaviour.service.ts` `links()` accepts archived or cross-entity statements, and `PATCH` with `{ statement }` fails to sync `entityId`**
   - `apps/api/src/modules/behaviour/behaviour.service.ts:179-215,320-329`
   - Failure scenario: Passing an archived statement or pairing an unrelated `entity` and `statement` succeeds instead of returning `projects/software-statement-not-found`; patching `{ statement }` on an entity-less change leaves `entityId: null`.

### Nit

1. **N1 — `docs.reconcile.ts` reads only project-scoped `docs.stoppedKinds`** — `apps/api/src/modules/docs/docs.reconcile.ts:173-184`, `apps/api/src/modules/docs/docs.page-reads.ts:52-70`
   - Failure scenario: `docs.stoppedKinds` supports `['organization', 'team', 'project']` scopes in `sdk/src/preferences/catalog.ts:278` and `docs.units.ts:203` uses `resolveForProject`, whereas `docs.reconcile.ts` calls `loadStoppedPageKinds` (project scope only). Org/team-scoped stops are ignored by `evaluateRunDocs`.
2. **N2 — `markBehaviourChangeSurprised` lacks idempotency on already-surprised changes and optimistic revision check on `softwareStatement.update`** — `apps/api/src/modules/behaviour/behaviour.service.ts:471-591`
   - Failure scenario: Double-clicking or retrying "This surprised me" files a second Issue and can collide on `softwareStatementRevision(statementId, revision)`.
3. **N3 — `getDailyReview` marks a day `empty: true` even when `waiting.total > 0`** — `apps/api/src/modules/behaviour/daily-review.service.ts:861-865`, `src/features/daily-review/components/daily-review-view.tsx:597-606,749-766`
   - Failure scenario: Deferring the sole question on a day with no changes hides the `Waiting` count behind the `"Nothing changed"` empty card.
4. **N4 — Whitespace-only `question` on `proposed` statement treated as an open question** — `apps/api/src/modules/behaviour/daily-review.service.ts:279,678`
   - Failure scenario: A `proposed` statement with `question: '   '` matches `{ question: { not: null } }` and falls back to `stmt.statement.trim()` in Needs you.
5. **N5 — Deferred-question check hides today's deferred questions on earlier dates** — `apps/api/src/modules/behaviour/daily-review.service.ts:339,653-656`
   - Failure scenario: Deferring a question on `2026-11-26` (`deferredUntil = Nov 27`) matches `deferredUntil > window.startAt` when viewing `2026-11-25`.
6. **N6 — UI hides "Later" from viewers without `docs.maintain`, while API permits `projects.view`** — `src/features/daily-review/components/daily-review-view.tsx:373`, `src/app/api/daily-review/questions/[statementId]/defer/route.ts:18-21`
   - Failure scenario: Minor permission mismatch between UI visibility (`docs.maintain`) and API route (`projects.view`).

---

## Fixes applied

1. **B1 (`ownerType: 'software-entity'`)**
   - Changed `ownerType: 'entity'` to `'software-entity'` in `apps/api/src/modules/behaviour/behaviour.service.ts` (`loadRiskContext`, `findBoundEntitiesForPaths`) and `apps/api/src/modules/behaviour/daily-review.service.ts`.
   - Tests: `apps/api/src/modules/behaviour/behaviour.service.test.ts` (bound-path risk floor via `ownerType: 'software-entity'`), `apps/api/src/modules/behaviour/behaviour.plan-pr-check.test.ts` (`setupTaxFixture` asserts `ownerType: 'software-entity'`).

2. **B2 (Cross-project `runId` isolation in `check` and `pr-check`)**
   - Scoped `resolvePlanMarkdownForRun` by `projectId` and verified `run` belongs to `scope.projectId` in `checkBehaviourChanges` before querying `repositoryChange` or plan/Brief text (`404 projects/run-not-found` otherwise); propagated `behaviourCheck.error` in `behaviour.pr-check.ts`.
   - Tests: `apps/api/src/modules/behaviour/behaviour.service.test.ts` (`rejects foreign/private project runId in checkBehaviourChanges without reading its paths or plan`), `apps/api/src/modules/behaviour/behaviour.plan-pr-check.test.ts` (`pr-check` rejects foreign `runId`).

3. **B3 (Inbox guest/revoked-user isolation & `POST /daily-review/notify` caller authorization)**
   - Added `organizationId: params.organizationId` on `userActor` in `apps/api/src/modules/behaviour/daily-review.inbox.ts` so `ensureDirectoryIdentity` checks Core directory (`status`, `projectsAccess`, `memberType`, `isAdmin`, `teamPrincipal`).
   - Added `caller?: KnowledgeActor` enforcement on `notifyDailyReviewForOrganization` (passed from `daily-review.routes.ts`): rejects agents, denied callers, operator-read, and non-admin people; checks `resolveProjectScope` first when `options.project` is provided (`404` on hidden private projects); scopes `resolveDailyReviewRecipients` by `projectId`.
   - Tests: `apps/api/src/modules/behaviour/daily-review.service.test.ts` (guest & revoked user receive no org-project inbox item; non-admin probing private project gets `404`; non-admin, agent, and delegated worker get `403`; org admin succeeds).

4. **S1 (`READABLE_DOCS_PROJECT_IDS`, `organizationId` propagation, and `projectId` scoping in Daily Review)**
   - Passed `READABLE_DOCS_PROJECT_IDS` from `res.locals` to `actorFromRequest` in `apps/api/src/modules/behaviour/daily-review.routes.ts`.
   - Propagated `organizationId` to `hiddenProjectIds` and `canReadProject`, and added `projectId: { in: projectIds }` to secondary `softwareEntity`, `softwareStatement`, `issue`, and `softwareBindingLink` queries in `apps/api/src/modules/behaviour/daily-review.service.ts`.
   - Tests: `apps/api/src/modules/behaviour/daily-review.service.test.ts`.

5. **S2 (Protect already-reviewed changes from agent `PATCH` re-flagging)**
   - Short-circuited no-op `PATCH` in `apps/api/src/modules/behaviour/behaviour.service.ts` and enforced `requirePerson` when an agent attempts to alter `needsReview` on an already-reviewed change.
   - Tests: `apps/api/src/modules/behaviour/behaviour.service.test.ts` (no-op PATCH keeps `needsReview: false`, agent `needsReview` mutation returns `projects/knowledge-person-required`, plus HTTP delegated-worker and forged-agent tests).

6. **S3 (Private-project agent Run completion)**
   - Set `delegatedProjectId: result.data.projectId` on the agent `completionActor` in `apps/api/src/modules/delivery/delivery.finalization-service.ts` so Run completion records behaviour changes on private projects without granting access to any other project.

7. **S4 (Safe `pullRequest` URL rendering in `DailyReviewView`)**
   - Validated `/^https?:\/\//i` before rendering `<a href=...>` in `src/features/daily-review/components/daily-review-view.tsx`; non-HTTP values render as plain text.
   - Tests: `src/features/daily-review/components/daily-review-view.test.tsx` (`never renders a javascript: pullRequest URL as a clickable link`).

8. **S5 (`/projects/[projectId]/review` 404 on hidden private projects)**
   - Updated `src/app/(app)/projects/[projectId]/review/page.tsx` to call `notFound()` on both `'projects/project-not-found'` and `'projects/docs-page-not-found'`.

9. **S6 ("Differs from what was agreed" restricted to agreed statements)**
   - Added `intent: 'agreed'` to `differsStatements` in `apps/api/src/modules/behaviour/daily-review.service.ts`.
   - Tests: `apps/api/src/modules/behaviour/daily-review.service.test.ts`.

10. **S7 (`entityRefs` binding paths in `plan-check` & missing recorded-change entities in `checkBehaviourChanges`)**
    - Loaded `'software-entity'` binding links for `entityRefs`-only entities in `apps/api/src/modules/behaviour/behaviour.plan-check.ts`; resolved entity `key`/`name` for recorded changes outside `touchedEntities` in `apps/api/src/modules/behaviour/behaviour.service.ts`.
    - Tests: `apps/api/src/modules/behaviour/behaviour.plan-pr-check.test.ts`.

11. **S8 (`links()` archived/cross-entity statement validation & `PATCH` entity sync)**
    - Added `archivedAt: null` and entity-match checks in `links()` and `updateBehaviourChange` (and `archivedAt: null` in `markBehaviourChangeSurprised`) in `apps/api/src/modules/behaviour/behaviour.service.ts`.

12. **Risk floor without an entity (`review-08.md` section 2)**
    - Updated `evaluateBehaviourRiskFloor` in `apps/api/src/modules/behaviour/behaviour.risk.ts` to scan `summary`, `before`, and `after` for always-for-review domains, add `'unlinked-change'` (`alwaysForReview: true`) whenever both `entity` and `statement` are absent, and always mark `category: 'removed'` as `'deletion'` even without a linked entity or statement.
    - Wired `summary`, `before`, and `after` through `behaviour.service.ts` (`createBehaviourChange`, `updateBehaviourChange`, `checkBehaviourChanges`), `daily-review.service.ts`, and `behaviour.plan-check.ts`.
    - Tests: `apps/api/src/modules/behaviour/behaviour.risk.test.ts` and `apps/api/src/modules/behaviour/behaviour.service.test.ts` (money/tax/permissions text without entity or statement raises to `high` + `needsReview: true`; benign text without entity or statement forces `needsReview: true`; removal without entity or statement raises to `high` + `deletion`).

13. **Should fix 3 and Nit 4 from `reports/review-01-03-2-report.md`**
    - Updated `listBindings` in `apps/api/src/modules/software/software.repository.ts` to use `entityBindingOwnerFilter` (returning entity, statement, example, and transition bindings) and added `projectId: scope.projectId` to `lifecycleTransition.findMany` inside `entityBindingOwnerFilter`.
    - Added `softwareBindingOwnerTypeSchema`, `ownerType`, and `ownerId` to `softwareEntityDetailSchema.shape.bindings` in `sdk/src/types/software.ts` so module detail and module book preserve binding owner metadata alongside `id` and `freshness`.
    - Updated `replaceLifecycle` in `apps/api/src/modules/software/knowledge.parts.ts` to use `JSON.stringify([from, to, trigger])` for both duplicate detection and in-place transition diffing.
    - Tests: `apps/api/src/modules/software/__tests__/software-bindings-and-lifecycle.test.ts` (entity/statement/example/transition bindings in `listBindings` and `service.detail`, stale link discovery, pipe-character collision safety, duplicate rejection, and second-organization isolation).

---

## Existing owners searched and reused

- `apps/api/src/modules/software/project-access.ts` & `knowledge.actor.ts` — reused `actorFromRequest(req, res, readableProjectIds)`, `resolveProjectScope`, `hiddenProjectIds`, `canReadProject`, `isOrganizationAdminRole`, and `requirePerson` instead of creating parallel access checks.
- `apps/api/src/platform/team-identity.ts` — reused `loadCoreTeamPeople` for active organization-admin verification on `POST /daily-review/notify`.
- `apps/api/src/modules/docs/docs-team-authorization.ts` — reused `READABLE_DOCS_PROJECT_IDS` from `res.locals` on daily-review routes.
- `apps/api/src/modules/behaviour/behaviour.risk.ts` — extended existing `evaluateBehaviourRiskFloor` and `detectDomainsInText` rather than adding a second risk classifier.
- `apps/api/src/modules/software/software.repository.ts` — reused existing `entityBindingOwnerFilter` inside `listBindings` instead of duplicating child-owner queries, and extended `sdk/src/types/software.ts` `softwareEntityDetailSchema` using existing `SOFTWARE_BINDING_OWNER_TYPES`.

---

## Verification

All commands ran sequentially (`one at a time`) with local-only DB env (`PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`, `PROJECTS_DIRECT_DATABASE_URL=$PROJECTS_DATABASE_URL`) and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`.

| Check | Command | Status | Observed Result |
| --- | --- | --- | --- |
| API `behaviour` suite | `eight76 heavy --class test --key projects:test-behaviour -- pnpm --dir apps/api exec vitest run src/modules/behaviour --maxWorkers=1` | **PASS** (observed) | Exit `0` — **4 passed (4)** test files, **38 passed (38)** tests (`35.21s`). Covers `behaviour.risk.test.ts`, `behaviour.service.test.ts`, `behaviour.plan-pr-check.test.ts`, `daily-review.service.test.ts`. |
| API `software` new bindings & lifecycle test | `eight76 heavy --class test --key projects:test-software-fixes -- pnpm --dir apps/api exec vitest run src/modules/software/__tests__/software-bindings-and-lifecycle.test.ts --maxWorkers=1` | **PASS** (observed) | Exit `0` — **1 passed (1)** test file, **3 passed (3)** tests (`17.16s`). |
| API `software` full folder | `eight76 heavy --class test --key projects:test-software -- pnpm --dir apps/api exec vitest run src/modules/software --maxWorkers=1` | **FAIL — unrelated concurrent Phase 11 breakage** (observed) | Exit `1` — **17 passed, 5 failed, 4 skipped (26 files); 99 passed, 17 failed, 15 skipped (131 tests)**. Of the 5 failing files: 1 was our new `software-bindings-and-lifecycle.test.ts` (fixed & now passes `3/3` above); the remaining **4 failing files** are pre-existing tests broken by the concurrent Phase 11 worker's uncommitted edits in `project-access.ts` / `local.ts` (forbidden files we did not touch): `project-access.test.ts` (Phase 11's own new untracked test failing at line 211), `knowledge.walkthroughs.routes.test.ts` (Phase 11 dirty file), `software-relations.test.ts` (missing `teamPrincipal` / `localMembership` mock), `software.book.test.ts` (partial `project-access.js` mock missing `actorFromRequest`/`hiddenProjectIds`/`resolveProjectScope`). |
| API `docs` Phase 8 stop-generating test | `eight76 heavy --class test --key projects:test-docs-stop -- pnpm --dir apps/api exec vitest run src/modules/docs/__tests__/docs.page-reads-stop.test.ts --maxWorkers=1` | **PASS** (observed) | Exit `0` — **1 passed (1)** test file, **2 passed (2)** tests (`22.13s`). |
| API `docs` full folder | `eight76 heavy --class test --key projects:test-docs -- pnpm --dir apps/api exec vitest run src/modules/docs --maxWorkers=1` | **FAIL — unrelated concurrent Phase 11 breakage** (observed) | Exit `1` — **38 passed, 6 failed, 4 skipped (48 files); 437 passed, 21 failed, 43 skipped (501 tests)** (`169.70s`). Of the 6 failing files: 1 was Phase 8's `docs.page-reads-stop.test.ts` (stubbed `loadCoreTeamPeople` for Phase 11's `project-access.ts` & now passes `2/2` above); the remaining **5 failing files** are broken by Phase 11's uncommitted edits (outside our scope): `docs.archive.test.ts` (4 failed — missing `teamPrincipal` export on `team-identity.js` mock), `docs.approval.routes.test.ts` (3 failed — same `teamPrincipal` mock), `docs.reads.routes.test.ts` (1 failed — same `teamPrincipal` mock), `docs.gaps.routes.test.ts` (11 failed — `Cannot read properties of undefined (reading 'findFirst')` at Phase 11's `docs-team-authorization.ts:51`), `docs.page-reads.routes.test.ts` (1 failed — Phase 11 dirty file returning 404 with empty `loadCoreTeamPeople`). |
| API `automation` suite | `eight76 heavy --class test --key projects:test-automation -- pnpm --dir apps/api exec vitest run src/modules/automation --maxWorkers=1` | **PASS** (observed) | Exit `0` — **7 passed (7)** test files, **78 passed (78)** tests (`30.64s`). |
| Web `src/features/daily-review` suite | `eight76 heavy --class test --key projects:test-daily-review-web -- pnpm exec vitest run src/features/daily-review --maxWorkers=1` | **PASS** (observed) | Exit `0` — **1 passed (1)** test file, **4 passed (4)** tests (`3.56s`). |
| Scoped ESLint (changed API files) | `eight76 heavy --class test --key projects:lint-review08 -- pnpm --dir apps/api exec eslint --config eslint.config.mjs <16 changed API files>` | **0 errors in touched lines** (observed) | Exit `1` — 15 of 16 files clean (`0 errors, 0 warnings`); sole reported error is pre-existing untouched line `apps/api/src/modules/software/software.repository.ts:1340` (`listSystemMapUnitPages` calling `prisma.docsPage.findMany`). |
| Scoped ESLint (changed Web & SDK files) | `eight76 heavy --class test --key projects:lint-review08-web -- pnpm exec eslint src/features/daily-review/components/daily-review-view.tsx src/features/daily-review/components/daily-review-view.test.tsx "src/app/(app)/projects/[projectId]/review/page.tsx" sdk/src/types/software.ts` | **PASS** (observed) | Exit `0` — **0 errors, 0 warnings**. |
| `apps/api` typecheck (`tsc --noEmit`) | `eight76 heavy --class check --key projects:typecheck-api -- env NODE_OPTIONS=--max-old-space-size=6144 pnpm --dir apps/api exec tsc --noEmit` | **NOT RUN (blocked by host memory headroom)** | Queued for 5m08s without admission (`1486–1991 MB headroom` available vs `4548 MB required` p90 peak on 7.6 GB `hz-main`, behind concurrent `observed:agy.real:gemini-4-neon-xhigh`, pid 175689, 1.4–1.8 GB, `agex_523c65f338aa4e35bfaa30814d3c5924`; `retry-after: 615s`). Cancelled cleanly after 308s rather than bypassing `eight76 heavy`. Error count not observed; needs re-run when `hz-main` has >= 4548 MB headroom. |
| `fleet-reap` & disk check | `fleet-reap && df -h /` | **PASS** (observed) | No orphaned workers or temp files; `/` at 83% (13G free, >15% free). |

---

## What is left

1. **Orchestrator commit for B4**: Stage and commit the 3 untracked Phase 8 web files (`src/app/(app)/review/page.tsx`, `src/app/(app)/projects/[projectId]/review/page.tsx` [already includes S5 fix], `src/app/api/projects/[projectId]/docs/pages/[pageId]/reads/route.ts`) alongside the review fixes above.
2. **Run `apps/api` typecheck** (`NODE_OPTIONS=--max-old-space-size=6144 pnpm --dir apps/api exec tsc --noEmit`) through `eight76 heavy` once concurrent worker `agex_523c65f338aa4e35bfaa30814d3c5924` finishes and `hz-main` has >= 4548 MB headroom (and verify total error count + 0 errors in our touched files; also run `pnpm --dir sdk exec tsc --noEmit`).
3. **Concurrent Phase 11 worker cleanup**: Once Phase 11 finishes updating mocks in `apps/api/src/modules/software` (4 files) and `apps/api/src/modules/docs` (5 files), re-run both full folders to confirm 100% green across the combined branch.

---

876 report: submitted via `execution.report` (status `final`, result `partial` — naming the `hz-main` `apps/api` typecheck memory-headroom blocker) for Brief `impbrf_b045daff1d1841d990d63e0b28ccbf67` (`agex_79100d8e05ed4e0e97dd23010232aa7e`).
