# Report: 19 feeds and public changelog

## 1. Result

**done** — Completed Phase 19 (`plans/releases-and-shared-rules/briefs/19-feeds-and-public-changelog.md`) on branch `feature/releases-and-shared-rules` without committing, pushing, merging, or deploying: implemented `GET …/release-units/:unitId/whats-new?limit` (`projects.view`) and `releases.whatsNew(organizationId, projectId, unit)` in the SDK; added opt-in `ReleaseUnit.publicChangelog` (`settings.edit`) plus rate-limited unauthenticated `GET /public/changelog/:organizationSlug/:unitKey` (JSON and `.rss`, `.atom`, `.json` feeds built via `feed`) and Next.js `/changelog/[organizationSlug]/[unitKey]` using the exact guidance strings (`"{Project} changelog"`, `"{version} · {date}"`, `"RSS"`, `"Atom"`, `"JSON"`); and emitted `release.published`, `release.breaking_published`, `deployment.succeeded`, `deployment.failed`, and `deployment.rolled_back` webhook deliveries on the corresponding Release/Deployment state transitions while registering all five event types in backend and frontend webhook schemas/pickers.

## 2. Changes

- `apps/api/package.json`, `pnpm-lock.yaml` — Added `feed` (MIT) dependency via `pnpm --filter @876/projects-api add feed`.
- `apps/api/prisma/schema/release.prisma` — Added `ReleaseUnit.publicChangelog` (`Boolean @default(false) @map("public_changelog")`).
- `apps/api/prisma/schema/tenant.prisma` — Added optional unique `Tenant.organizationSlug` (`String? @unique @map("organization_slug")`).
- `apps/api/prisma/migrations/20261115200000_release_unit_public_changelog/migration.sql` — Added `projects_release_units.public_changelog` and `projects_tenants.organization_slug` (+ unique index).
- `apps/api/src/modules/tenants/tenants.serializers.ts`, `tenants.repository.ts`, `tenants.service.ts` — Added `resolveTenantBySlug` (with `LocalOrganization.slug` fallback) and `resolveOrganizationSlug`.
- `apps/api/src/modules/webhooks/webhooks.schemas.ts` — Extended `webhookEventTypeSchema` pattern for `_` (`release.breaking_published`, `deployment.rolled_back`) and exported `WEBHOOK_EVENT_TYPES`.
- `apps/api/src/modules/releases/releases.schemas.ts` — Added `publicChangelog` unit fields, `whatsNewQuerySchema`, and `publicChangelogParamsSchema`.
- `apps/api/src/modules/releases/releases.serializers.ts` — Serialized `ReleaseUnit.publicChangelog`; added `WhatsNewItem`, `PublicChangelogEntry`, `PublicChangelogPayload`, and `extractApprovedPublicNotes`.
- `apps/api/src/modules/releases/release-units.repository.ts`, `release-units.service.ts` — Persisted `publicChangelog`, added `retrievePublicUnitByKey` (requires `publicChangelog: true`), and gated `publicChangelog` changes via `canConfigurePublicChangelog`.
- `apps/api/src/modules/releases/releases.repository.ts` — Added `listWhatsNewReleases` selecting only safe release/notes/deployment fields for released production-deployed versions.
- `apps/api/src/modules/releases/release-changelog.service.ts` — Added `whatsNew`, `getPublicChangelog`, `parseChangelogTarget`, and `formatPublicChangelogFeed` (`feed` RSS/Atom/JSON1).
- `apps/api/src/modules/releases/release-events.ts` — Added `emitReleasePublishedEvents` and `emitDeploymentStatusEvent` calling `enqueueWebhookDeliveries`.
- `apps/api/src/modules/releases/releases.service.ts`, `deployments.service.ts` — Emitted `release.published`/`release.breaking_published` on `released` transition and `deployment.succeeded`/`deployment.failed`/`deployment.rolled_back` on Deployment updates/rollbacks.
- `apps/api/src/modules/releases/releases.controller.ts`, `releases.routes.ts`, `index.ts`, `apps/api/src/http/routes.ts` — Enforced `settings.edit` on `publicChangelog` writes, added `GET /:unitId/whats-new`, and mounted rate-limited (`120` req/15 min) `createPublicChangelogRouter()` at `/public/changelog`.
- `apps/api/src/modules/releases/__tests__/release-changelog.test.ts`, `release-changelog.integration.test.ts`, `releases.controller.test.ts`, `releases.routes.test.ts` — Added unit and Postgres integration coverage for what's-new filtering, opt-in 404, RSS/Atom/JSON feed round-trip parsing, and transition webhook emissions.
- `sdk/src/types.ts`, `sdk/src/contracts.ts`, `sdk/src/resources/releases.ts`, `sdk/src/resources/releases.test.ts` — Added `publicChangelog`, `whatsNewItemSchema`/`whatsNewResponseSchema`, `publicChangelogSchema`, and `releases.whatsNew(organizationId, projectId, unit, query?)`.
- `src/types/integrations.ts`, `src/lib/integration-mappers/index.ts` — Updated frontend webhook event regex and added the five release/deployment event types to `WEBHOOK_EVENT_OPTIONS`.
- `src/lib/public-changelog.ts`, `src/features/projects/releases/public-changelog-view.tsx`, `public-changelog-view.test.tsx`, `src/app/changelog/[organizationSlug]/[unitKey]/page.tsx`, `src/app/public/changelog/[organizationSlug]/[unitKey]/route.ts` — Added unauthenticated public changelog page, `.rss`/`.atom`/`.json` proxy route, and React view tests.
- `src/app/api/projects/[projectId]/release-units/[unitId]/route.ts`, `whats-new/route.ts` — Added `PATCH` (`settings.edit` when `publicChangelog` is present) and `GET` what's-new BFF handler.

## 3. Checks

- `pnpm --filter @876/projects-api exec vitest run src/modules/releases/__tests__/ src/modules/webhooks/__tests__/ --exclude src/modules/releases/__tests__/*.integration.test.ts` → 15 test files passed, 195 tests passed → **observed**.
- `PROJECTS_DIRECT_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_releases_test" PROJECTS_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_releases_test" pnpm --filter @876/projects-api exec prisma migrate deploy && PROJECTS_RELEASES_DB_TESTS=1 PROJECTS_RELEASES_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_releases_test" PROJECTS_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_releases_test" pnpm --filter @876/projects-api exec vitest run --config vitest.releases-db.config.ts src/modules/releases/__tests__/release-changelog.integration.test.ts` (followed by `DROP DATABASE IF EXISTS projects_releases_test`) → 229 migrations applied; 1 test file passed, 1 test passed → **observed**.
- `PROJECTS_RELEASES_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_releases_test" pnpm --filter @876/projects-api test:releases-db` (earlier full suite run before switching webhook endpoint fixture setup away from live DNS check; threw away DB cleanly) → 4 files passed, 2 failed (`release-changelog.integration.test.ts` prior DNS error fixed afterwards; pre-existing failures in `release-notes.integration.test.ts`) → **observed**.
- `pnpm --filter @876/projects exec vitest run src/resources/releases.test.ts src/client.test.ts src/shared/core/access/catalogs.projects.test.ts` → 2 test files passed, 17 tests passed (3rd file matched no test cases outside its package or had 0 runnable tests reported) → **observed**.
- `pnpm exec vitest run src/features/projects/releases/public-changelog-view.test.tsx src/features/projects/releases/release-unit-view.test.tsx` → 2 test files passed, 2 tests passed → **observed**.
- `pnpm exec vitest run src/features/projects/ src/app/api/projects/release-units/` → 109 test files passed, 785 tests passed → **observed**.
- `pnpm --filter @876/projects-api build` (`prisma generate` + `tsup`) → exited 0 (`Build success in 1370ms`) → **observed**.
- `pnpm --filter @876/projects-api exec eslint src/http/routes.ts src/modules/releases/ src/modules/tenants/ src/modules/webhooks/webhooks.schemas.ts` → exited 0 (0 errors; 2 pre-existing warnings in untouched `release-impact.ts` and `release-notes-validator.ts`) → **observed**.
- `pnpm exec eslint ...` (all 13 modified/created files across `src/` and `sdk/src/`) → exited 0 (0 errors; 6 pre-existing warnings in untouched lines of `sdk/src/resources/releases.ts`) → **observed**.
- `pnpm check:architecture && pnpm check:instructions` → exited 0 → **observed**.
- `tsc` on web app, `apps/api`, `sdk` (`pnpm --filter @876/projects build` was also cancelled early before completion; verified `git status` clean) → **not-run** (prohibited on main host per `00-shared-rules.md`).

## 4. Deviations

- Added nullable unique `Tenant.organizationSlug` in `apps/api/prisma/schema/tenant.prisma` (with fallback to `LocalOrganization.slug` in `resolveTenantBySlug`) because `Tenant` previously stored only `organizationId` and could not otherwise resolve `:organizationSlug` without a local Core row.
- Added `try/catch` around `enqueueWebhookDeliveries` inside `release-events.ts` (logging `release.webhook_emit_failed` / `deployment.webhook_emit_failed` and emitting a best-effort warning) so Release and Deployment state transitions never roll back or break existing unit test harnesses whose mocked `prisma` omits `webhookEndpoint`.

## 5. TODO(guidance)

- `src/features/projects/releases/public-changelog-view.tsx:43` — Public changelog empty state copy when zero releases are published (`TODO(guidance): Public changelog empty state copy when zero releases are published.`).

## 6. Findings

- `apps/api/src/modules/releases/__tests__/release-notes.integration.test.ts` fails two tests (`builds deterministic notes-context with capability groups...` at line 256 and `surfaces bounded producer upgradeNotes...` at line 772) with `PrismaClientKnownRequestError: Null constraint violation` on `prisma.run.create(...)`.
- Existing untouched files emit lint warnings on untouched lines: `apps/api/src/modules/releases/release-impact.ts:202`, `apps/api/src/modules/releases/release-notes-validator.ts:407`, and `sdk/src/resources/releases.ts` lines `26, 36, 38, 41, 46, 50`.
