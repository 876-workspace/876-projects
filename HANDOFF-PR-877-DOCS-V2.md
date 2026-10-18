# PR #877 Docs v2 implementation handoff

Paused at the user's request on October 18, 2026. This is a work handoff,
not a software Docs page. Implementation is incomplete. Do not resume until
the user requests it.

## Assignment and overriding instructions

- [x] Work on PR `876-workspace/876#877`, integration branch
  `feature/projects-docs-wiki-replacement`.
- [x] Treat the user's **Docs v2 Refinement Spec** as taking precedence over
  the original audit.
- [x] Follow subsequent steering: **skip CI**. Do not restart remote CI
  triage or present local checks as remote CI approval.
- [x] Follow subsequent steering: **no legacy, no backwards compatibility**.
  Runtime contracts now use `planId` only. No old-field aliases, old URL
  redirects, legacy Plan reads, or transitional permission fallback.
- [x] Pause implementation and produce this checklist handoff.
- [ ] On resume, read repository `AGENTS.md` and its required rules before
  substantive work. Use pnpm and native `apply_patch` edits.

## Workspace state

- Repository: `/root/projects/876`.
- HEAD: `8b29b0ca156111a082ea6756ddc6fe875605d631`.
- Branch: `feature/projects-docs-wiki-replacement`.
- Large unfinished working tree: over 100 changed tracked files plus new
  migrations, scripts, routes and tests. Preserve staged and unstaged changes.
- Some changes, including the initial Software-to-Maintain move, existed
  when this continuation started; they have been preserved and extended.
- No commit, push, PR update, merge, production deployment, or shared database
  mutation was performed during this continuation.
- Projects tracking setup failed with MCP/internal identity errors. The user
  explicitly authorized proceeding with “skip and proceed.” No healthy Live
  presence or assignment IDs were fabricated. No subagents were used.

## Immediate resume priority: known failing last edit

- [ ] **Fix the duplicate `promoted` declaration in
  `apps/projects-api/src/modules/docs/docs.revisions.repository.ts`.**
  `publishRevision` already declares `const promoted` for
  `tx.docsRevision.updateMany` around line 252. The last edit introduced
  another `const promoted` for `tx.docsPage.updateMany` around line 272.
  Rename the latter to `pagePromotion` and make the new count check reference
  `pagePromotion.count`. This edit was not fixed because the user paused work.
- [ ] Format that edit and the latest changed files.
- [ ] Rerun the revision repository unit tests and Docs database tests. Both
  **currently fail to load** because of this duplicate identifier. Earlier
  passing results below predate the last edit and are not a final green state.
- [x] Read final results of the typechecks launched before the pause: API
  session `15927` and Projects app session `98221` both exited successfully.
  They started before the last CAS edit; rerun after fixing it regardless.

## Completed implementation todos

### Plans domain and canonical API

- [x] Dedicated Plans persistence exists: `Plan`, `PlanRevision`,
  `PlanAssociation`, adoption/pinning, rendering and export ownership under
  `apps/projects-api/src/modules/plans`.
- [x] Remove Plan lifecycle fields from modeled Docs persistence and keep
  Plans and Docs repositories separate.
- [x] Preserve Plan and revision identities during source extraction.
- [x] Include archived Plan sources so historical pins remain resolvable.
- [x] Transfer original Wiki Plan metadata where available; normalize raw
  source `plan`/`specification` kinds during extraction rather than in reads.
- [x] Check revision body SHA-256 hashes and source/destination presence
  before retiring source Docs rows.
- [x] Add Plan foreign keys for Runs, Tasks and adoptions, including composite
  revision ownership and revision-requires-Plan checks.
- [x] Rename runtime `planPageId` to `planId` across API, MCP, shared contracts,
  SDK input types, serializers, repositories, consumers and relevant tests.
- [x] Add physical `plan_page_id` to `plan_id` migration, preserving values
  and renaming related constraints and index.
- [x] Remove the one-release alias normalizer and compatibility tests.
- [x] Remove old Wiki Plan routes, Docs-to-Plan fallback resolution and
  Software URL redirects. Old URLs have no compatibility route.
- [x] Add strict API regression tests rejecting `planPageId` input.
- [x] Fix Plans search to include revision body text without overwriting its
  text predicate with the kind predicate.
- [x] Remove raw legacy Plan/specification fallback branches from readers.

### Domain enforcement and migration safety

- [x] Keep destructive Wiki M6 removal out of this integration branch.
- [x] Add regression checks preventing Wiki drops/deletes and premature
  source Plan deletion in branch migrations.
- [x] Keep original source rows physically retained, with source columns
  unmodeled; archived source Plan Docs rows do not enter reader results.
  This is retention in migration SQL, not a runtime compatibility path.
- [x] Add Plans-to-Docs and Docs-to-Plans import restrictions.
- [x] Add direct Docs query restriction outside the Docs module.
- [x] Move the remaining Delivery Tier 1 Docs query behind the Docs public
  entrypoint, retaining the caller transaction.
- [x] Retain the Docs mode database CHECK and existing content contracts /
  deterministic anti-pollution lint.
- [x] Remove unused `DocsNavigation` model, relations, shared schema, ID
  prefix and Live seed writes; page hierarchy is canonical.
- [x] Add read-only extraction audit and rollback-only fixture verifier.

### Software consolidation and reader experience

- [x] Remove the Software project tab and old Software page routes.
- [x] Move existing diagnostics into `/projects/:projectId/docs/maintain` and
  entity detail into `/docs/maintain/entities/:entityRef`.
- [x] Gate Maintain routes and mutations with dedicated `docs.maintain`.
  Remove transitional `projects.edit` permission fallback.
- [x] Add per-user/project Read/Maintain preference toggle, gated by access.
- [x] Link Runs needing Docs attention from Run surfaces.
- [x] Expose entity Part of / Related context on reader pages.
- [x] Replace first-page redirect at Docs root with authored `docs-home`
  content when present plus category cards from the page tree.
- [x] Add repository-seeding guidance for empty Docs.
- [x] Move section owner/version details out of the main article into source
  metadata disclosure, and add a quiet Updated line.
- [x] Preserve existing Change Tour UI under its new route. Its location
  under `/docs/change-tours` still needs semantic review; it is not stored
  as a DocsPage.

### Progressive engine

- [x] Scope-check Run identity before deriving Docs context.
- [x] Union recorded server paths, including rename old paths, with caller
  hints; report source, observation time, head and omitted caller paths.
- [x] Add bounded GitHub PR observation fallback with total timeout, abort,
  connection/repository checks and before/after head consistency checks.
- [x] Cache successful observations through existing RepositoryChange data.
- [x] Add `structureVersion`, revision base structure version, section base
  version and base body storage.
- [x] Require expected structure version for supported structural edits.
- [x] Make draft revisions complete section snapshots.
- [x] Serialize authored promotion with page lock and published pointer CAS.
  The latest CAS count check has the known naming bug above.
- [x] Add pure bounded Markdown three-way merge; non-overlapping edits can
  compose, conflicts require repair.
- [x] Keep unchanged snapshot sections from counting as Run documentation
  evidence.
- [x] Evaluate post-merge satisfaction from published evidence, retaining
  superseded-but-published authored evidence after generator publication.
- [x] Record canonical generator snapshots and `rendererKey`; refresh creates
  a complete published revision and publication atomically.
- [x] Suppress generated revisions when fingerprint/version are unchanged.
- [x] Require trusted default-branch observation and deployed server SHA
  matching merge SHA before using runtime snapshots for post-merge generation.
- [x] Move exact path bindings on observed renames and record a move reason.
- [x] Adjust Tier 1 completion gate to unaddressed/open obligations. Explicit
  blocked state remains debt but clears the completion gate per refinement.

## Remaining implementation todos

### Finish and verify the current change

- [ ] Fix the known duplicate declaration first.
- [ ] Recheck all changed files with formatting, scoped lint and typechecks.
- [ ] Add/verify regression coverage for the failed page CAS count path.
- [ ] Recheck runtime callers for stale field names. Remaining `planPageId`
  occurrences outside fixtures should be only intentional rejection tests.
  Historical migrations and captured native-session fixtures retain original
  source names; do not rewrite historical evidence merely for a clean search.
- [ ] Review the complete staged/unstaged diff; no final branch review or
  commit has been completed.
- [ ] Reconcile retained source extraction/audit machinery with the latest
  “no legacy” scope. Do not reintroduce aliases or redirects, or perform an
  unrequested destructive shared-data operation.

### Engine hardening still incomplete

- [ ] Refresh/invalidate cached change sets on push and PR-sync events.
  Current refresh is lazy via `docs_context` when cache is absent or known
  head differs; it is not a full webhook-driven freshness implementation.
- [ ] Complete structural edit handling for section removal/key rename and
  page reparenting, including version bumps wherever these operations exist.
- [ ] Extend identity-first bindings beyond exact path rename handling;
  implement orphaned-binding obligations and periodic binding health checks.
- [ ] Add the informational merge status check and measured rollout policy.
- [ ] Add a reliable post-deployment generator retry path. Current SHA guard
  emits pending warnings when the deployed code does not match the merge;
  it does not automatically retry after deployment.
- [ ] Re-run shadow evaluation with Plans/delivery negative cases and add
  the work-narrative metric/judge sampling.

### Reader and reference follow-up scope

- [ ] Add a single canonical reader listing/filter implementation feeding
  navigation/search/sitemap/previous-next. Current reader queries remain
  centralized in the Docs repository but still use separate queries.
- [ ] Enforce stub exclusion and outline Incomplete labels consistently.
- [ ] Complete per-project profile-default categories and binding rules by
  group; soft covered-entity links and unbound-page stale advisories remain.
- [ ] Make all page summaries present and <=160 characters; current create
  contract has the upper bound, not a complete historical/content backfill.
- [ ] Re-author Live inline Evidence lines into structured source references
  and render them in the disclosure.
- [ ] Implement typed reference components: PropertyTable, MCP, OpenAPI,
  config/data model, TypeDoc/CLI/jobs, with Storybook last.
- [ ] Expose structured generator snapshots through reader contracts and UI,
  separate rendererVersion from generatorVersion, and flatten structured
  content into search documents. Storage groundwork exists; typed UI does not.
- [ ] Finish reader typography/callouts and permission-sensitive metadata
  presentation; validate Maintain completeness against every requested panel.
- [ ] Tighten content contracts where necessary and expose revision `reason`
  consistently in history/Maintain while keeping it out of reader prose.

### Explicitly skipped / external release work

- [ ] CI triage and remote workflow repair are **skipped by user request**.
- [ ] No stacked repair PRs have been created or pushed.
- [ ] No merge/release has occurred.
- [ ] Shared database audit refresh is externally blocked by Neon quota
  (`53000`). Do not claim persistent verification from local fixtures.
- [ ] Destructive Wiki contraction/export/classification remains outside this
  integration release. Latest no-legacy steering may remove this work from
  scope; there is no authorization here to destroy persistent data.

## Verification evidence and limitations

Completed before the last broken CAS edit:

- [x] Fresh isolated database applied all **101 migrations** successfully.
- [x] Extraction fixture: 2 Plans, 2 matching body hashes, 3 preserved
  Run/Task/adoption pins, zero orphans, idempotent rerun, retained source rows,
  and canonical `plan_id` values verified. All fixture DDL/data rolled back.
- [x] API focused regression run: **57 files passed, 642 tests passed**,
  7 files / 93 tests skipped by environment guards.
- [x] After Tier 1 adjustment: **3 files, 46 tests passed**.
- [x] Docs database: **16 tests passed** before the last CAS edit.
- [x] Plans database: **3 files, 19 tests passed**.
- [x] Projects UI focused run: **7 files, 38 tests passed**.
- [x] MCP focused run: **3 files, 91 tests passed**.
- [x] Shared contracts/diff/guidance: **3 files, 31 tests passed**.
- [x] Canonical pin and import/query boundary tests passed. Initial broad
  boundary run timed out under CPU pressure; explicit integration-test timeout
  and lower worker count resolved it.
- [x] API, Projects app and MCP typechecks each passed at earlier checkpoints.
  MCP initially found two Run fixtures missing `docsStatus`; both were fixed
  and its typecheck subsequently passed.
- [x] Scoped API lint passed after moving the Delivery query. Existing unused
  `_pageRef` warnings remain in `docs.apply.test.ts`; Next pages discovery emits
  a configuration warning in the API lint environment.
- [x] `git diff --check` passed at the last observed check.
- [ ] **Current state is not green:** the last CAS edit causes a duplicate
  identifier parse failure in both revision unit and Docs database suites.

Useful local commands after the first fix:

```bash
pnpm --filter @876/projects-api generate
pnpm --filter @876/projects-api test src/modules/docs/__tests__/docs.revisions.repository.test.ts --maxWorkers=1
pnpm --filter @876/projects-api test:docs-db
pnpm --filter @876/projects-api test:plans-db
pnpm --filter @876/projects-api exec tsx scripts/verify-docs-plan-extraction.ts
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api exec tsc --noEmit
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-app exec tsc --noEmit
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-mcp exec tsc --noEmit
git diff --check
```

Isolated PostgreSQL is at `127.0.0.1:55438`, user `postgres`, no password.
Databases: `docs_test`, `plans_test`, `docs_refinement_test`,
`docs_refinement_clean`, and fresh `docs_v2_canonical`. Test configurations
guard their expected database names. `docs_refinement_test` deliberately keeps
pre-canonical columns so the rollback-only extraction fixture can exercise
both extraction and the canonical rename. Do not run the fixture against a
shared or production database. Do not run multiple memory-heavy typechecks
and large test suites together; one API typecheck was killed under contention.

## Main file map

- `apps/projects-api/prisma/schema/{docs,plans,delivery}.prisma`
- `apps/projects-api/prisma/migrations/20261017190000_docs_plans_domain/`
- `apps/projects-api/prisma/migrations/20261017200000_docs_purity_contract/`
- New migrations `20261018010000` through `20261018050000` for concurrency,
  Plan pin integrity, page hierarchy, generated snapshots and canonical pins.
- `apps/projects-api/src/modules/docs/docs.{context,apply.repository,revisions.repository,generators.repository,reconcile,merge}.ts`
- `apps/projects-api/src/modules/external-work-items/github-change-set.ts`
- `apps/projects-api/src/providers/github-issues.ts`
- `apps/projects-api/src/modules/plans/` and Delivery/Run Task pin consumers.
- `apps/projects-api/scripts/{audit,verify}-docs-plan-extraction.ts`
- `apps/projects/src/app/(app)/projects/[projectId]/docs/`
- `apps/projects/src/features/docs/components/`
- `packages/projects/src/types.ts`, `types/docs.ts`, `richdoc/textdiff.ts`
- `docs/architecture/projects-plan-workspace.md`
- `docs/architecture/projects-wiki-contract-release.md` (historical persistent
  counts are explicitly dated; October 18 shared refresh did not succeed).
