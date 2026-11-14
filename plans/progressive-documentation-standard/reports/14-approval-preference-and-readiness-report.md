# Phase 14: Approval preference and readiness

Implemented Steps 1–4 and the SDK/API/MCP tests in Step 6. Step 5 (Web) is intentionally deferred to the next worker. No commit, push, deployment, production read, or database migration application was performed. Prisma Client generation completed.

## Confirmed before implementation

- The original `publishBatch` at `docs.unit-publication.repository.ts:170` staged units through `applyPatch` and immediately called `publishRevision`. `writeBatch` was at `docs.units.repository.ts:71`; its finalizer set `unitStatus: 'draft'` at line 283. The branch is in this existing batch publication path; there is no second section writer. In the implementation, `publishRevision` sets `state: 'published'` at `docs.revisions.repository.ts:357` and advances `publishedRevisionId` at line 385 in the same transaction.
- `DocsRevision` starts at `apps/api/prisma/schema/docs.prisma:291`. Originally it had `state` defaulting to `draft`, `runId`, `draftedByKind`, `draftedById`, and `publishedAt`, with no publisher membership column. `listDraftsForRun` selects draft revisions associated with a Run; merge reconciliation promotes these through `publishRevision`.
- `publishRevision` (`docs.revisions.repository.ts`, originally line 159) resolves a publication boundary and evidence inside its transaction, checks section/structure versions, supersedes the old revision, advances the page pointer, and materializes sections. `publishDraft` (`docs.revisions.ts:216`) resolves scope/revision and supplies publication options/evidence. Approval reuses `publishRevision` and the evidence resolved and stored when the unit was staged, preserving the original observation.
- The preference resolver is `resolveForProject(organizationId: string, projectId: string, keys: readonly string[], source: Definitions = preferenceDefinitionsWithExtensions): Promise<ResolvedPreference[]>`, in `preferences.service.ts:327`.
- The person permission check is `actor.permissions.includes('docs.maintain')`, as in `docs.teamspaces.routes.ts:215`. Approval resolves the Core person by the verified session's user ID and checks active membership, Projects access, and this permission. It does not trust a service caller's membership header as proof of a person. Existing agent/service write routes retain their existing `docsAccess` guards; approval retains Docs module and Team authorization as well.
- Readiness owners were `classifyUnitReadiness` / `toFriendlyDocReadiness` in `project-docs.service.ts`, `DOCS_CURRENT_STATUS` and its summary/drilldown uses in `project-progress.service.ts`, the persistence reads in `docs.progress.ts`, and `DocReadinessState` / `DocReadinessFriendlyLabel` in `sdk/src/project-reads.ts`. The deferred web consumer is `src/features/projects/docs/project-docs-readiness.tsx`.
- Organization locks use `PreferenceValue.locked` (`preference_values.locked`); the existing resolver gives a broader locked scope precedence. The catalog permits organization, team, and project overrides, with no personal scope. No lock implementation was added.
- Inspection corrected one assumption in the brief: the authored publisher previously deleted search entries for removed sections but did not insert authored search entries; search also reads live sections directly. Generated-reference publication already maintained its search index. The shared authored publisher now refreshes changed section index rows only during publication. Staging for approval reaches neither live sections nor index writes.
- The latest existing migration was `20261114000000_plan_documents`; the new migration is `20261114180000_docs_approval`.

## Delivered contracts and behavior

- SDK preference `docs.approval` uses the exact supplied text, defaults to `off`, and is enforced and agent-visible at organization/team/project scopes. The new `docs` group is labeled `Documentation` in exported `PREFERENCE_GROUP_LABELS`.
- `@876/projects/docs-readiness` exports `DOCS_READINESS_STATES`, `DocsReadinessState`, `DOCS_READINESS_LABELS`, and `docsReadiness`. The old readiness types and classifier functions are removed without aliases. Written, published `draft` pages count as `current`; verification status retains its separate meaning.
- Schema and migration add `awaitingApproval` / `awaiting_approval` and `publishedByMembershipId` / `published_by_membership_id` to the existing physical table `projects_docs_revisions`, with the specified defaults/nullability and no data backfill.
- Each unit write batch resolves `docs.approval` once. Off publishes immediately. On leaves revision state `draft`, sets `awaitingApproval: true` and `runId: null`, and retains the published pointer and live sections. New pending pages remain outside reader navigation/detail/search. Another write discards the previous pending revision through the existing discard path, transactionally, before staging its replacement. Requirements still close on writing.
- `POST /v1/organizations/:organizationId/projects/:projectId/docs/pages/:pageRef/approve` publishes the pending revision, clears its approval flag, records the person's membership ID and publication time, marks the bound entity documented, and returns page detail. The publication activity records the person's user ID. Agents and people without permission receive `projects/docs-approval-forbidden`; no pending revision returns `projects/docs-approval-not-pending`, with the supplied error messages.
- Both the merge query and merge loop exclude pending approvals. The shared publisher also refuses an approval revision without explicit human publisher attribution, protecting the existing agent publication route.
- Page detail includes `approval: { awaiting, since, approvedBy: { id, name } | null, approvedAt }`. `approvedBy.id` is the Core membership ID. Timestamps are Unix seconds. A removed/unresolvable person is labeled `Unknown person`.
- Project readiness returns `approvalEnabled`, rows with `readiness` and `readinessLabel`, and `counts` / `byReadiness` using `current`, `needs-update`, `missing`, and `awaiting-approval`. `counts.pendingTotal` and `truncated` remain available. Full-scope counts and drilldown predicates use the same classifier inputs; counts do not depend on the capped row list.
- SDK `docs.approve(org, projectId, pageRef, options?)` posts to the approval route and parses page detail. It is also exposed as `createProjectsSessionClient(...).docs.approve(...)` so the web can use verified person authority.
- MCP has no approval tool. `docs_write` returns the supplied `Published {n} pages.` / `Saved {n} pages for approval...` text, including replayed batches. The additive optional `approvalEnabled` result field distinguishes approval mode even when no units are accepted. The tool description explains approval and verification separately.

## Exact handoff for the web worker

1. Import `DocsReadinessState`, `DOCS_READINESS_STATES`, and `DOCS_READINESS_LABELS` from `@876/projects/docs-readiness`. Remove the old type imports, old labels, `under-review`, and `friendlyReadiness` from the readiness component. There is no compatibility alias.
2. Consume `projects.projects.docsReadiness(...)` / the existing readiness read with:
   - `approvalEnabled: boolean`;
   - `counts.current`, `counts['needs-update']`, `counts.missing`, `counts['awaiting-approval']`, and `counts.pendingTotal`;
   - `rows[].readiness` and `rows[].readinessLabel`;
   - `byReadiness` using those same four state keys, and `truncated`.
3. Coverage tabs are exactly `All`, `Up to date`, `Out of date`, `Not written`, and, only when `approvalEnabled`, `Awaiting approval`. Render the SDK labels instead of duplicating them. Phase 15 owns moving/restyling the table.
4. On Maintain page detail, consume `detail.approval.awaiting`, `.since`, `.approvedBy.id`, `.approvedBy.name`, and `.approvedAt`. Format Unix seconds as dates. Render `Waiting for approval since {date}` while pending and `Approved by {name} on {date}` for an approval. Show `Approve` only to people with `docs.maintain`; the API independently enforces permission.
5. Add the Next.js POST handler under `src/app/api/projects/[projectId]/docs/` and call SDK `docs.approve(org, projectId, pageRef, { signal: request.signal })`. Authenticate the browser action with the existing `requireApiAccess({ module: 'documentation', permission: 'docs.maintain' })` pattern. Forward the signed-in person's access token with `createProjectsSessionClient({ baseUrl, accessToken, ... })` from `@876/projects/session`. `getAuthSession` / `isSignedSession` in `src/lib/auth/session.ts` are existing token access points. The service-authenticated global `projects` client and `x-actor-membership-id` alone cannot approve. Return/refresh the resulting detail, and surface the two registered approval errors.
6. Pending new pages have no reader detail until approved. Their readiness row supplies `id` / `pageKey` for the approval action; the POST response supplies their first published detail. Existing published pages continue to return their previous sections plus pending approval metadata.
7. Add the `docs` group to the preference form's ordered groups and consume `PREFERENCE_GROUP_LABELS.docs` (`Documentation`) from `@876/projects/preferences`. The existing form has its own ordered group list, so exporting the catalog group alone does not display the preference.
8. Add the deferred web tests: approval tab hidden while approval is off, approval button permission, date/person labels, and the handler's session-authenticated SDK call. Do not edit the forbidden `src/features/docs/components/docs-data.tsx`.

## Verification

- Observed: `pnpm --filter @876/projects-api generate` succeeded with Prisma 7.9.1.
- Observed: `pnpm --filter @876/projects exec vitest run src/docs-readiness.test.ts src/preferences src/resources/docs.test.ts src/resources/project-reads.test.ts src/session.test.ts src/publication.test.ts src/boundaries.test.ts` passes: **9 files, 78 tests**.
- Observed: changed API tests pass in the supported-suite run below. They cover staging two units with approval off/on, replacing pending revisions, verified-person route permission and spoofing denial, identity outages returning 503 without publication, no-pending error, recorded publisher, publication-only indexing, page-detail approval metadata, merge exclusion, and draft-current readiness/drilldown parity.
- Observed: `pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts` passes: 1 file, 8 tests, including both result messages and the zero-accepted approval case.
- Observed: `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` passes. Web/API/SDK type-checks were not run, as instructed.
- Observed: targeted ESLint over changed API TypeScript files passes. ESLint emits its existing missing-Next-pages-directory diagnostic when run from the API package. No API `boundaries` script exists; SDK boundary/publication tests cover the new export.
- Observed: `pnpm exec vitest run src/features/projects/docs` exits 1 because no test files exist at that filter. Step 5 and its web tests remain assigned to the next worker.
- Observed: `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/projects --maxWorkers=2` finishes with **246 passed, 45 failed, 82 skipped** (27 passed files, 4 failed files, 10 skipped files). All failing suites require sockets: `docs-team-authorization.test.ts`, `baselines.test.ts`, `gantt.test.ts`, and `project-reads.routes.test.ts`. This host rejects their listeners with `listen EPERM`; the tests consequently time out. The same run also reports 45 listener errors.
- Observed after the final identity-outage handling change: the same API command excluding only those four socket-dependent suites passes: **27 files passed, 10 skipped; 218 tests passed, 82 skipped**. The new approval HTTP tests exercise Express and its real session/service authentication in process, so they run without opening a listener. The exact command was:

  ```bash
  pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/projects --maxWorkers=2 \
    --exclude src/modules/docs/__tests__/docs-team-authorization.test.ts \
    --exclude src/modules/projects/__tests__/baselines.test.ts \
    --exclude src/modules/projects/__tests__/gantt.test.ts \
    --exclude src/modules/projects/__tests__/project-reads.routes.test.ts
  ```
- Database integration tests: **could not run here**. Docker inspection of `876-projects-issues-test-postgres` is denied by the sandbox (`permission denied ... /var/run/docker.sock`). No alternative database was used. Added cases in the existing Docs integration suite cover immediate publication/readiness/progress, retained reader content, unpublished new pages, requirement closure, replacement, merge query exclusion, approval attribution, and search isolation before/after approval.
- Retired-label grep was run exactly over `apps sdk/src src mcp/src`. It reports seven lines: six in the deferred web readiness component and one unrelated Time test note (`Under review`). No retired readiness types/labels/classifier remain in API Docs/Projects, SDK, or MCP source. The repository-wide grep cannot become empty within the requested non-web scope.
- `git diff --check` passes. No production PROJ data was queried; the new classification handles its published `draft` pages without a backfill.

## Work tracking availability

876 Projects MCP tools were not exposed in this session's available tools. Local `eight76 mcp status` / `discover` reported Codex CLI registration missing. No external tracking record or session result was fabricated; this repository report is the handoff record.

## Web step

Implemented Step 5 within the brief's web scopePaths (`src/features/projects/docs`, the Maintain page, `src/app/api/projects/[projectId]/docs`). Nothing committed.

- `src/features/projects/docs/project-docs-readiness.tsx`: the retired `DocReadinessFriendlyLabel`, `under-review`, `friendlyReadiness` and `counts.needsUpdate/underReview` are gone. Tabs are `All` plus the SDK `DOCS_READINESS_STATES` rendered with `DOCS_READINESS_LABELS` (`Up to date`, `Out of date`, `Not written`); `Awaiting approval` appears only when `approvalEnabled`. Rows use `row.readiness` / `row.readinessLabel`; tabs read `data.counts[state]` and `data.byReadiness[state]`.
- New `src/features/projects/docs/docs-approval.tsx`: renders `Waiting for approval since {date}` or `Approved by {name} on {date}` (UTC `en-GB` dates from Unix seconds), and an `Approve` button only when `approval.awaiting && canApprove`. It posts to the route handler, refreshes on success and shows the API error message otherwise.
- Maintain page (`.../docs/maintain/pages/[...key]/page.tsx`): renders `DocsApproval` with `detail.approval` and `canAccess(access, 'docs.maintain')`.
- New route `src/app/api/projects/[projectId]/docs/approve/route.ts` (POST, body `{ pageRef }`): `requireApiAccess({ module: 'documentation', permission: 'docs.maintain' })`, then `createProjectsSessionClient({ baseUrl: projectsApiUrl(), accessToken })` with the signed-in person's token and `docs.approve(org, projectId, pageRef, { signal })`. It maps `projects/docs-approval-forbidden` to 403 and `projects/docs-approval-not-pending` to 409 locally, because `src/app/api/_lib/error-status.ts` is outside the brief scope (without a mapping both would be 400).

Observed checks:

- `grep -rn "under-review\|Under review\|DOCS_CURRENT_STATUS\|DocReadinessFriendlyLabel" src` prints nothing (exit 1).
- `pnpm exec vitest run src/features/projects/docs`: 2 files, 7 tests pass (tabs hide `Awaiting approval` while off, show it while on, SDK label rendered; approve button only with `canApprove`; pending/approved date and person labels; POST then refresh and error surfacing).
- `pnpm exec vitest run src/app/api/projects`: 43 files, 202 tests pass, including the new approve route test (4 tests: session-token SDK call with no service client, 403 passthrough without approving, the two error status mappings, 422 without a page).
- ESLint over the changed web paths is clean; Prettier applied. Web type-check was not run (OOM on this host), so type correctness of the new files is unverified by `tsc`.

Not done (outside web scopePaths, flagged for the orchestrator):

- Handoff item 7: `src/features/preferences/preference-form.tsx` still has its own `ORDERED_GROUPS` / `GROUP_HEADINGS` without `docs`. The `docs.approval` preference does render (unlisted groups are appended) but under the raw heading `docs` instead of `Documentation` until `docs` is added there or the file is brought into scope.
- The readiness table has no inline Approve action; approval is on the Maintain page only, as the brief specifies. A new page that is still pending has no reader detail, so it cannot be opened on that page until approved (handoff item 6); an approval entry point for such pages is a Phase 15 or follow-up decision.

## Fix pass 1

Fixed the unpublished-page detail gap in the API and SDK. No web files were edited in this pass, and nothing was committed.

- Both detail routes (`GET .../docs/pages/:pageRef` and `GET .../docs/pages/by-key`) accept `includePending=true`. They accept verified person sessions while preserving service access, the Documentation module guard, and Team authorization.
- Pending reads and `approvePage` share `resolveApprovalActor`: the verified session user must resolve to exactly one active Core person with Projects access and `docs.maintain`. Agents, including service callers spoofing maintainer headers, and non-maintainers requesting pending content receive `projects/docs-approval-forbidden`. A person-directory outage returns `projects/identity-unavailable` without reading pending content.
- The authorized opt-in returns the awaiting-approval revision's section snapshots even when the page has no published revision, with `approval.awaiting: true` and the revision's creation time. Removed sections are omitted; internal visibility is preserved. It does not publish or change the published pointer. Without opt-in, detail still uses the existing reader query: previous published content, or not-found for a new pending page.
- SDK `docs.page` and `docs.pageByKey` accept typed `DocsPageReadOptions.includePending`, preserve request signals, and expose these reads on the person-session client alongside approval. Web callers still need to opt in using verified person authority; web wiring was outside this fix's scope.
- Added in-process Express tests exercising actual session/service authentication, actor resolution, and the detail service for maintainer access to a new pending page, default/explicit-false reader isolation, previous published content, non-maintainer rejection, agent-header spoofing rejection, identity outages, malformed flags, and both detail routes. Repository tests pin the pending query's tenant/project, internal visibility, lifecycle, and approval-state restrictions. SDK tests cover flag encoding and bearer-session forwarding.

Observed verification (all commands exited before completion):

- Brief SDK command, `pnpm --filter @876/projects exec vitest run src/docs-readiness.test.ts src/preferences`: **exit 0; 4 files, 45 tests passed**.
- SDK command including changed resources/session and publication boundaries, `pnpm --filter @876/projects exec vitest run src/docs-readiness.test.ts src/preferences src/resources/docs.test.ts src/session.test.ts src/boundaries.test.ts src/publication.test.ts`: **exit 0; 8 files, 79 tests passed**.
- Brief API scope with bounded workers, `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/projects --maxWorkers=2`: **exit 1; 28 files passed, 4 failed, 10 skipped; 257 tests passed, 45 failed, 82 skipped**. The 45 failures and 45 listener errors are confined to the same four socket-dependent suites recorded above; this sandbox rejects their listeners with `listen EPERM`. The new detail HTTP tests passed without opening sockets.
- Repeating that API command with only the four known socket-dependent suites excluded passed: **exit 0; 28 files passed, 10 skipped; 228 tests passed, 82 skipped**. Exact command:

  ```bash
  pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/projects --maxWorkers=2 \
    --exclude src/modules/docs/__tests__/docs-team-authorization.test.ts \
    --exclude src/modules/projects/__tests__/baselines.test.ts \
    --exclude src/modules/projects/__tests__/gantt.test.ts \
    --exclude src/modules/projects/__tests__/project-reads.routes.test.ts
  ```

- Focused detail-route, read-repository, and approval-route verification: **exit 0; 3 files, 26 tests passed**.
- `pnpm --filter @876/projects build` and `pnpm --filter @876/projects-api build`: **both exit 0**. Generated SDK declarations include the pending-read option and session methods. API build included successful Prisma Client generation; no migration was applied.
- ESLint over all API files changed by this fix: **exit 0**, with the existing missing-Next-pages-directory diagnostic. Full API lint exited 1 with **262 errors and 60 warnings** outside this fix's files. There is no API `boundaries` script; SDK boundary/publication tests passed above.
- API type-check attempts with the default configuration and with `NODE_OPTIONS=--max-old-space-size=2400` were both killed with **exit 137** before emitting TypeScript diagnostics. A completed API type-check is not claimed.
- Database integration tests remained skipped in the standard suite; no database or production data was accessed. `git diff --check` passed.
- 876 Projects MCP tools remained unavailable in the session; `eight76 mcp status` reported Codex CLI registration missing. This report records the fix locally.

## Web follow-up

Wired the pending-page read into the web scope. Nothing committed.

- New `src/features/projects/docs/maintain-page-detail.ts` (`readMaintainPageDetail`): a viewer with `docs.maintain` reads the page by key with `createProjectsSessionClient` (the signed-in person's access token) and `{ includePending: true }`; the service credential cannot be used because the API refuses pending reads from it. A viewer without `docs.maintain`, or a session without an access token, gets the ordinary reader detail from the service client. The Maintain page (`.../docs/maintain/pages/[...key]/page.tsx`) and its `markReviewed` action both read through it, so a new page awaiting approval opens with its pending sections, the `Waiting for approval since ...` note and the Approve button.
- New `src/features/projects/docs/maintain-page-href.ts` (`maintainPageHref`, client-safe, reuses `docsPageHref` encoding). Readiness rows with `readiness === 'awaiting-approval'` now link (row and title) to `/projects/{id}/docs/maintain/pages/{key}`; other rows keep the reader link.
- Tests added: `maintain-page-detail.test.ts` (maintainer person token + includePending, no service read; non-maintainer and missing-token fall back to reader read), `project-docs-readiness.test.tsx` (awaiting-approval link and encoding; other rows keep the reader link), and Maintain `page.test.tsx` (pending page renders section, waiting note and Approve button, read called with `canMaintain: true`).

Observed checks:

- `pnpm exec vitest run src/features/projects/docs "src/app/api/projects/[projectId]/docs"`: exit 0; 5 files, 19 tests passed. Including the Maintain page test directory: 6 files, 20 tests passed.
- ESLint over the changed web paths: exit 0, no output; Prettier applied. Web type-check was not run (OOM on this host), so `tsc` correctness of the new files is unverified.

## Orchestrator review (attempt 1)

No findings after one fix pass. Verified by the orchestrator (observed): SDK 453 tests, API docs and projects 302 passed / 82 skipped (database integration suites could not run here: Docker socket denied), MCP 8, web 20; readiness grep prints only an unrelated Time test note; `git diff --check` clean. Fix pass 1 added the maintainer-only `includePending` read so a new page awaiting approval can be opened and approved. Preference form shows the `docs` group as "Documentation". The `docs_approval` migration is NOT applied; it needs the owner's go (shared database).
