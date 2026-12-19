# Report: Organization and project documentation settings

Issue: PROJ-962 · Phase 3 · Branch `feat/docs-settings` (from `feat/docs-publications-model`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

Documentation requirements are now settings. A `DocsPolicy` record holds an organization default (with a floor) and optional project overrides that may only tighten it. One server-side resolver, `resolveDocsPolicy(tenantId, projectId)`, returns the effective policy with a source per field (`project`, `organization`, `built-in`). The built-in default is `required`, `contracts`, `stripe`. The resolver now drives `docs.check` (which returns `policy`), Run completion, Run docs evaluation, `docs.write` review and depth, coverage, Brief docs, Brief snapshots, release readiness and project docs readiness. The `docs.depth`, `docs.approval` and `docs.gate` preferences are deleted. Organization Settings, Documentation and a Documentation section on Project Settings show inherited values with their source.

## Changes

- Schema and migration `20261219160000_docs_policies`: table `projects_docs_policies` with nullable fields that inherit, a floor only on the organization row, unique `(tenant, project)` with nulls not distinct. The migration moves existing organization and project values of `docs.depth`, `docs.approval` (to `publishing.requireReview`) and `docs.gate` (`off` to advisory; `contracts` and `all` to required with that scope) into policy rows, then deletes those preference values.
- SDK: `sdk/src/types/docs-policy.ts` (enforcements, scopes, discovery settings, agent rights, publishing, floor, stored record, effective policy, `docsGateForPolicy`, `stricterDocsGate`); `policy` on the `docs.check` result; `docsDepth` and `docsGate` on Brief snapshots; `docs.policy.retrieveOrganization`, `updateOrganization`, `retrieve`, `update`, `effective`; the three preference definitions removed from the catalog and from the Documentation module setup.
- API: `docs.policy.ts` (resolver, floor checks, service) and `docs.policy.repository.ts`. Routes `GET/PUT /organizations/:organizationId/docs/policy` (settings view and edit), `GET/PUT /projects/:projectId/docs/policy` and `GET /projects/:projectId/docs/policy/effective` (project edit for people; worker authorization allows reads with `documentation.read` and the project write only with `documentation.manage`).
- Gate: `resolveRunDocsGate` returns the policy gate, or a stricter one pinned by the Run's snapshots, never a weaker one and never `off` by default. `resolveEffectiveDocsGate` combines a gate pinned on the Run with the resolved gate and falls back to the built-in `contracts` gate instead of `off`. With the Documentation module off nothing blocks (gaps are still computed).
- `docs.write`: review (`publishing.requireReview`) and depth are resolved in the units service and passed to `writeBatch`; the repository no longer reads settings.
- MCP: `docs_policy.get` read tool.
- Web: `/settings/documentation` (organization defaults and floor) and a Documentation section on the project Settings page, both with the shared `DocsPolicyForm`; API routes `src/app/api/docs-policy` and `src/app/api/projects/[projectId]/docs/policy`; a Documentation entry in the settings navigation.

## Changed files

- `apps/api/prisma/schema/docs.prisma`, `project.prisma`, `tenant.prisma`; `apps/api/prisma/migrations/20261219160000_docs_policies/migration.sql` (new); `apps/api/src/platform/ids.ts`
- `apps/api/src/modules/docs/docs.policy.ts`, `docs.policy.repository.ts` (new); `docs.controller.ts`, `docs.routes.ts`, `docs.units.ts`, `docs.units.repository.ts`, `docs.reconcile.ts`, `docs.coverage.ts`, `docs.brief.ts`
- `apps/api/src/modules/delivery/delivery.completion.ts`, `delivery.brief-snapshot.ts`, `delivery.worker-authorization.ts`; `apps/api/src/modules/releases/release-readiness.ts`; `apps/api/src/modules/projects/project-docs.service.ts`
- `sdk/src/types/docs-policy.ts` (new), `sdk/src/types/docs-units.ts`, `sdk/src/types.ts`, `sdk/src/contracts.ts`, `sdk/src/resources/docs.ts`, `sdk/src/preferences/catalog.ts`, `sdk/src/module-setup.ts`, `sdk/src/product/editions.ts`
- `mcp/src/docs-policy-tool.ts` (new), `mcp/src/tool-definitions.ts`, `mcp/src/tool-policy.ts`, `mcp/src/operations/catalog.ts`, `mcp/src/gateway/summaries.ts`
- `src/features/docs/settings/` (new: form, options, project section), `src/app/(app)/settings/documentation/page.tsx` (new), `src/app/api/docs-policy/route.ts` (new), `src/app/api/projects/[projectId]/docs/policy/route.ts` (new), `src/app/(app)/projects/[projectId]/settings/page.tsx`, `src/app/(app)/settings/_lib/settings-nav.ts`
- Tests: `docs.policy.test.ts`, `docs.policy.fixture.ts` (new); `docs.units.test.ts`, `docs.reconcile.test.ts`, `docs.brief.test.ts`, `docs.coverage.test.ts`, `docs.unit-doc-depth.test.ts`, `docs.gaps.test.ts`, `docs.gaps.routes.test.ts`, `docs.project-config.test.ts`; `delivery.completion.test.ts`, `delivery.brief-snapshots.test.ts`, `delivery.worker-session-authorization.test.ts`; `project-p4-execution.test.ts`; `preferences.service.test.ts`; `sdk/src/types/docs-policy.test.ts` (new), `sdk/src/preferences/catalog.test.ts`, `sdk/src/resources/docs.test.ts`; `mcp/src/docs-policy-tool.test.ts` (new), `mcp/src/operations/registry.test.ts`; `src/features/docs/settings/docs-policy-options.test.ts` (new), `src/app/(app)/settings/_lib/settings-nav.test.ts`

## Verification

After `pnpm install --frozen-lockfile` and `pnpm generate` in `apps/api` (local Prisma client only):

- `apps/api`, `vitest run --config vitest.config.ts` on the 14 changed API test files: 227 passed, 13 failed. The 13 failures are pre-existing and fail identically on the base branch without this change: 12 in `docs.gaps.routes.test.ts` (the route test's module-access path reaches an unmocked tenant lookup) and 1 in `docs.project-config.test.ts` ("enables the docs module and leaves approval off by default for a new project"). The resolver table tests (organization only, project tightening, project weakening refused, `disabled` allowed or refused by the floor), the completion tests (an unset policy blocks on contracts instead of `off`) and the route authorization tests pass.
- `sdk`: `docs-policy.test.ts`, `preferences/catalog.test.ts`, `settings-catalog.test.ts`, `resources/docs.test.ts`, `docs-templates.test.ts`: 205 passed.
- `mcp`: `docs-policy-tool.test.ts`, `docs-publication-tools.test.ts`: passed.
- Web: `docs-policy-options.test.ts` passed; `settings-nav.test.ts` "exposes the settings pages that are built today" fails on the base branch too (its expected list is out of date); I added the Documentation entry to that list.
- `prisma validate`: schema valid. Prettier and ESLint on changed files: clean apart from one pre-existing warning.

Checks not run, with the reason: the migration on a database and the database integration tests (no database here); `mcp/src/operations/registry.test.ts` (fails on the base branch with the zod schema error noted in Phase 2); rendering the settings pages in a browser (no browser by the runbook); full suite and repository-wide `tsc` (runbook).

## Deviations

- The policy lives in new files `docs.policy.ts` and `docs.policy.repository.ts` rather than `docs.project-config*.ts`, because `DocsPolicy` is its own model and `DocsProjectConfig` keeps the container classification.
- `docs.gate` is deleted with `docs.depth` and `docs.approval`: once the resolver replaces the gate resolvers, nothing reads it. Gate values already pinned in older Run and Brief snapshots are still read and can only tighten the policy gate. New Brief snapshots pin `docsDepth` and `docsGate` from the policy.
- Team-scoped values of the three preferences have no policy level and are dropped by the migration.
- With the Documentation module off, `docsDebtForRun` reports gate `off`, so the new `required` default never blocks an organization that does not use Docs. This keeps today's behaviour for those organizations.
- Edits outside the Brief's list that the change needs: `docs.units*.ts`, `docs.coverage.ts`, `docs.brief.ts`, `delivery.brief-snapshot.ts`, `delivery.worker-authorization.ts`, `release-readiness.ts`, `project-docs.service.ts`, the SDK preference catalog, module setup and editions text, the MCP registry files, two Next.js API routes and the settings navigation, and the tests that mocked the removed preferences.
- "Project admin" for people is enforced as the `projects.edit` permission plus Docs team authorization on the project, the guard the other project settings writes use; the organization policy needs `settings.edit`.

## Known limitations

- The discovery settings (adapters, source roots, excluded paths, SDK overrides) are stored and returned but not shown on the settings pages yet; Phase 5 reads them.
- Agent rights are stored and shown; enforcement of `publish` on writes stays with Phase 1's rule (propose writes drafts, manage publishes) until a later phase reads it.
- The organization page saves defaults without showing an effective preview, because the organization has no project to resolve against; inherited values show on each project.
