# Add catalog administration

Issue: PROJ-366 · Plan: Native AI catalog, Phase 13 · Worker: Claude `claude-sonnet-5-5` high on claude3

## Objective

People who run 876 Projects can see and correct the catalog without code. There are two levels:

- **Organization admins** see their unmatched models (observations) with suggestions, and resolve them with the model picker; past executions are backfilled. They see sync status read-only, and a banner when a model they use is deprecated or retiring.
- **Platform operators** (permission `projects.platform.manage`) edit what is global: family names and parents, and manual model fields (name, description, lifecycle, deprecation date, replacement model). They also run a sync now and read the sync history with its errors.

The catalog tables are global, so an organization admin must never change them.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1–4, 9 and 10 committed). Read `D04`, `D06` and `D07` in `plans/native-ai-catalog/decisions/`, the Phase 3, 9 and 10 reports, and the identity rules index `.agents/rules/identity/index.md` (only the permission-guard rows).

## Facts you need (verified 2026-12-06)

**Observations**

- `AiModelObservation` (`apps/api/prisma/schema/ai-catalog.prisma`, line 340) is tenant-scoped (`tenantId` nullable) with:
  - identity: `rawModelIdentifier`, `normalizedIdentifier`, `harnessKey`, `routeKey`, `reportedProviderKey`;
  - counts and resolution: `occurrenceCount`, `firstSeenAt`, `lastSeenAt`, `resolutionStatus` (`unresolved`, plus the values the reconcile code uses), `resolvedModelKey`, `resolvedByUserId`, `resolutionNote`.
- API routes in `apps/api/src/modules/ai-catalog/ai-catalog.routes.ts`: `GET /delivery/ai-catalog/observations` (list) and `POST /delivery/ai-catalog/observations/:id/reconcile` (actions `resolve`, `reject`, `reopen` and `review` in `reconcileObservation`, `ai-catalog.observation-repository.ts`).
- Resolving backfills executions. After Phase 3 it also fills `reasoningCanonical` and returns the number of executions updated.
- Web:
  - `src/features/delivery/components/catalog-observation-review.tsx` (71 lines; Phase 10 replaced its text input with the picker);
  - the route handler `src/app/api/ai-catalog/observations/[id]/reconcile/route.ts`, guarded by `requireApiAccess({ module: 'delivery', permission: 'delivery.manage' })`.
- Hugging Face lookup: `enrichModelObservations` (`ai-catalog.enrichment.ts`) and `createModelDiscovery` (`ai-catalog.discovery.ts`).

**Sync**

- `AiCatalogSyncRun` (`sourceKey`, `startedAt`, `completedAt`, `status`, `entitiesSeen`/`Created`/`Updated`/`Unchanged`/`SkippedByPrecedence`, `aliasesAdded`, `conflicts`, `failures`, `errorSummary`).
- `AiCatalogSource` (`key`, `name`, `priority`, `enabled`, `lastSyncAt`, `lastSuccessfulSyncAt`, `lastCheckedAt`, `etag`, `contentHash`).
- `GET /internal/ai-catalog/sync` runs everything under an advisory lock (Phase 2).

**Platform permission**

- The pattern is in `apps/api/src/modules/delivery/delivery.historical-routes.ts` (`requireInternalKey`, then `authorizeProjectsScope(req, 'projects.platform.manage')`, refusing with `projects/forbidden`) and in `guidance.controller.ts` (`authorizeAnyProjectsScope`).
- The web shows a "needs the platform manage permission" message in `src/features/delivery-library/module-gate.tsx:57`; copy its approach to checking the permission in the web app.

**Precedence**

- `manual` is source priority 1000 (`ai-catalog.merge.ts`), so a field written with `sourceKey: 'manual'` is never overwritten by a sync (D06). Family rows with `sourceKey: 'manual'` keep their name and parent (D04).

**Deprecation**

- `AiModel.lifecycle`, `deprecatedAt` and `metadata`. Phase 2 maps upstream `status: deprecated`.

**Web building blocks**

- Catalogue pages are under `src/app/(app)/runs/ai-catalog/` (Phase 10).
- The model picker is `src/ai/catalog/model-picker.tsx`, and model names render with `src/ai/catalog/model-name.tsx`.
- Settings pages are under `src/app/(app)/settings/`.

## Requirements

1. **Observation inbox (organization admins, `delivery.manage`).**
   - A page `src/app/(app)/runs/ai-catalog/review/page.tsx`, linked from the catalogue home with a count badge for unresolved observations.
   - It lists unresolved observations, newest `lastSeenAt` first: the raw identifier, harness (with its icon), route, provider, occurrences, first and last seen, and the number of executions affected (add this to the list response with one grouped count query).
   - Each row has:
     - **Suggestions:** up to 3 models from Phase 9 search on the normalised identifier, shown as "Suggested". They are never applied automatically (D07).
     - **Resolve:** a picker plus an optional note. The confirmation says "This updates N past executions."
     - **Reject:** for junk identifiers, with a note.
     - **Look up on Hugging Face:** only when the identifier looks like `owner/repo`. It calls a new endpoint (requirement 4) and shows what was found.
   - After resolve, show "Updated N executions".
   - Filters: status (unresolved, resolved, rejected) and harness.
2. **Sync status (read-only for organization admins).**
   - A section on the review page, or `runs/ai-catalog/sync`, showing each source: name, enabled, last check, last success, the last run's counts and status, and "Not modified" runs collapsed. Also the last 20 runs with their error summaries, expandable.
   - A source whose last success is more than 6 hours old shows a warning: "models.dev hasn't synced since <time>."
3. **Platform administration (`projects.platform.manage`).** These are global writes, so they live under `/v1/platform/ai-catalog/…`, guarded like `delivery.historical-routes.ts`:
   - `POST /v1/platform/ai-catalog/sync`: same as the internal route, returns the summaries.
   - `PATCH /v1/platform/ai-catalog/families/:key` with `{ name?, parentKey? }`. It writes `sourceKey: 'manual'` and refuses a parent cycle (walk up to 10 levels) with `projects/ai-family-cycle`.
   - `PATCH /v1/platform/ai-catalog/models/:key` with `{ name?, description?, lifecycle?, deprecatedAt?, replacementModelKey? }`.
     - It writes those fields with `sourceKey: 'manual'` on the row. Fields not sent keep their current value and source behaviour, because merge precedence works per row.
     - So that one manual edit doesn't freeze every upstream field, store manual overrides in `metadata.manualOverrides: { field: value }` and apply them after every sync merge in the models.dev and OpenRouter mappings (a small `applyManualOverrides(row)` in `ai-catalog.merge.ts`). Keep the row's `sourceKey` as the upstream source.
     - The same applies to families: `metadata` doesn't exist on `AiModelFamily`, so for families use `sourceKey: 'manual'` as D04 says.
     - `replacementModelKey` is stored in `metadata.replacementModelKey`.
   - `GET /v1/platform/ai-catalog/sync-runs?source=&limit=`.
   - Web: a "Catalogue administration" page at `src/app/(app)/runs/ai-catalog/admin/page.tsx`, shown only with the permission. It has:
     - a "Sync now" button with its result;
     - family editing (a tree with an inline rename and a parent picker limited to the same developer);
     - model editing (search with the picker, then a form for the fields above);
     - the sync history.
   - Every write is confirmed and shows what changed.
4. **Hugging Face lookup endpoint (organization).** `POST /delivery/ai-catalog/observations/:id/lookup` runs the existing discovery for that observation's identifier. It returns `{ found, author, license, baseModels, suggestedModelKey }` and writes the external ref (`sourceKey: 'huggingface'`) when found. It never resolves.
5. **Deprecation banner (organization).**
   - A component `src/ai/catalog/deprecation-banner.tsx` shown on the catalogue home, the AI delivery report and the Fleet page header (find its layout in `src/app/(app)/fleet/layout.tsx`).
   - It lists models this organization used in the last 30 days, or that its routing policy names (`routesByRole`, `modelsByHarness`), whose lifecycle is deprecated or retired or whose `deprecatedAt` is within 30 days.
   - Text: "<Model> is deprecated" or "<Model> retires on <date>", with the replacement when set ("Use <Replacement> instead").
   - It can be dismissed per model for 7 days (localStorage).
   - Data comes from a new `GET …/ai-catalog/deprecations` endpoint: one query, joining 30-day executions and the policy keys.
6. **Tests:**
   - Inbox: affected-execution count, suggestions never auto-applied, the resolve confirmation count.
   - Platform routes: forbidden without the permission; family cycle refused; a manual override survives a simulated sync merge; `replacementModelKey` stored.
   - Deprecations: used model within 30 days, policy model, dismissed.
   - Lookup: found and not found.
   - Web components: inbox row actions, the admin page hidden without the permission, the banner.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations. Overrides live in existing `metadata` JSON, and families use `sourceKey`.
- UI visibility is not authorization: every write is checked on the API with the permission above.
- In `apps/api/src/modules/ai-catalog/sources/`, edit only the call to `applyManualOverrides` in the two mapping or sync files. Don't edit `apps/api/src/modules/delivery/delivery.usage.ts`, `cli/**` or `mcp/**`.
- Copy: sentence case, plain, no exclamation marks. Visible copy says "catalogue" in this area.
- Pre-launch: no compatibility aliases or re-exports.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Change feed and notifications (D13 later), editing harness bindings in the UI (seed-owned), and editing prices (models.dev-owned).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run apps/api/src/modules/ai-catalog --maxWorkers=1` (from `apps/api`)
- `npx vitest run "src/app/(app)/runs/ai-catalog" src/ai/catalog --maxWorkers=1`
- Screenshots at 390 px and 1280 px of the review inbox, the admin page and the banner, in `plans/native-ai-catalog/reports/13-screens/`.

## Deliverables

Write `plans/native-ai-catalog/reports/13-catalog-administration.md`: Summary, Changes, Changed files, Verification table, Deviations, Known limitations.

## Run constraints (2026-12-06, added by the orchestrator)

- No Phase 13 code exists on the branch yet; build it from this Brief. Work only in `/root/wt/native-ai-catalog`.
- Don't commit, push, stash or reset. Run no typecheck (`tsc`, `pnpm typecheck`): the machine runs out of memory, and the orchestrator runs one at the end. Run vitest by path with `--maxWorkers=1`.
- Set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never apply a migration.
- A Phase 6 worker is editing `cli/`, `mcp/`, `sdk/src/delegations.ts`, `sdk/src/agent-configuration.ts`, the API `agent-configuration` and `delivery` modules and the `rawProfile` web files. Don't edit those.
- If you run out of room, write a partial report listing finished and unfinished files.
