# Phase 4 implementation report — Decisions and glossaries

## Outcome

Complete. Implemented Git-owned ADR and glossary one-way sync (`eight76 knowledge sync`, daemon auto-sync on `origin/main` movement, and server sync/rebind routes), strict read-only enforcement on Git-owned GlossaryTerms and Decisions across API, MCP, and Web naming the owning file, Glossary and Decisions web screens with hover and tap term definitions inside Docs and Decisions, updated repository guidance and canonical charter sources naming the three Git-owned exceptions (`.agents/adr/`, `GLOSSARY.md`, `GLOSSARY-MAP.md`), seeded in-place `GLOSSARY.md` and 16 promoted ADRs in `876-projects`, and drafted the 876 monorepo seed glossaries under `plans/software-understanding/seed/876/`. Also fixed `addBriefNote` and `addPhaseNote` so signed-in `actorUserId` wins over `body.authorUserId`.

Per `plans/software-understanding/briefs/04-launch.md`, no MCP calls were made, no commits/pushes/deployments were executed, `/root/projects/876` was never modified, and all commands ran with the DATABASE SAFETY dummy URLs (`postgresql://x:x@127.0.0.1:1/none`).

## Brief items status

| # | Brief item | Status | Evidence |
| --- | --- | --- | --- |
| 0 | Fix `addBriefNote` and `addPhaseNote` so signed-in `actorUserId` wins over `body.authorUserId`, with a test for each | Done | `apps/api/src/modules/delivery/delivery.plan-service.ts`, `apps/api/src/modules/plans/plan-phases.service.ts`, `apps/api/src/modules/plans/plans.routes.ts`, `delivery.one-brief.test.ts`, `plan-phases.service.test.ts` |
| 1 | `eight76 knowledge sync` beside `cli/src/guidance-sync.ts` reading default branch (`path`, `commit`, `hash`, parsed content) + daemon running it after `main` moves (`cli/src/daemon/local-tools-refresh.ts`) | Done | `cli/src/knowledge-sync.ts`, `cli/src/knowledge-sync.test.ts`, `cli/src/cli.ts`, `cli/src/index.ts`, `cli/src/daemon/local-tools-refresh.ts`, `cli/src/daemon/local-tools-refresh.test.ts` |
| 2 | Server sync: match by stable ID in `projects_knowledge_sources`, rename by hash, missing marks `missing` keeping record, bad file reports line & reason, Git-owned records read-only across API, MCP, and Web naming file | Done | `sdk/src/knowledge-files.ts`, `apps/api/src/modules/glossary/glossary.sync.ts`, `glossary.sync.test.ts`, `glossary.service.ts`, `delivery.plan-service.ts`, `apps/api/src/http/errors.ts`, `mcp/src/knowledge-tools.test.ts`, `mcp/src/decisions-tools.test.ts`, web decision/glossary views |
| 3 | Repository split keeps the record and its history | Done | `syncKnowledgeSources` (`splitFrom` + `stripPrefix`/`addPrefix` + frontmatter `id`) and `rebindSource` (`PATCH /knowledge-sources/:id`) verified in `glossary.sync.test.ts` |
| 4 | Screens: Glossary per project & shared (search, words to avoid, links); Decisions list & detail page with new body; glossary hover & tap in Docs and Decisions | Done (component/JSDOM verified; live DB-backed browser check not run under DATABASE SAFETY) | `src/features/glossary/*`, `src/app/(app)/glossary/page.tsx`, `src/app/(app)/projects/[projectId]/glossary/page.tsx`, `src/app/api/glossary/route.ts`, `src/features/decisions/*`, `src/features/projects/decisions/decision-inbox-view.tsx`, `src/components/ui/components/markdown.tsx`, `src/features/docs/markdoc/render.tsx` |
| 5 | Guidance: replace Decision template & planning text; name the three exceptions in docs-only rule; edit shared charter through `eight76 guidance` (this repository's guidance sources only; nothing published) | Done | `sdk/src/guidance/contracts.ts`, `sdk/src/guidance/charter.ts`, `sdk/src/guidance/seed.ts`, `sdk/src/guidance/agent-instructions.ts`, `cli/src/charter-block.ts`, `cli/src/guidance-sync.ts`, `AGENTS.md` |
| 6 | Seed: in-place `GLOSSARY.md` + <= 20 promoted ADRs in `876-projects`; monorepo glossary drafts under `plans/software-understanding/seed/876/` | Done | `GLOSSARY.md` (22 terms), `.agents/adr/0001..0016-*.md` (16 ADRs), `plans/software-understanding/seed/876/{GLOSSARY-MAP.md,GLOSSARY.md,apps/invoice/GLOSSARY.md,packages/billing/GLOSSARY.md}` — all validated by `sdk/src/knowledge-files.test.ts` |
| 7 | Report written to `plans/software-understanding/reports/04-decisions-and-glossary-report.md` | Done | This file |

## Existing owners searched and reused

- **Data model (no migration needed)**: Reused Phase 3 tables and columns (`projects_knowledge_sources`, `projects_glossary_terms`, `projects_glossary_term_revisions`, and `projects_decisions.{body_markdown,category,adr_number,provenance,source_ref}`). Verified `projects_decisions.provenance` is plain `TEXT` with no DB constraint, so `'git'` provenance required zero schema migration.
- **Knowledge & glossary API**: Extended `apps/api/src/modules/glossary/{glossary.service.ts,glossary.controller.ts,glossary.routes.ts}`, `apps/api/src/modules/software/knowledge.actor.ts` (`resolveTenantId`, `resolveProjectScope`, `canWriteProject`, `recordKnowledgeEvent`), `apps/api/src/modules/guidance/guidance.remote-url.ts` (`normalizeRemoteUrl`), and `apps/api/src/modules/delivery/delivery.worker-authorization.ts` (`software.manage` orchestrator guard).
- **Decisions API & MCP**: Reused `apps/api/src/modules/delivery/{delivery.plan-service.ts,delivery.repository.ts,delivery.serializers.ts,delivery.decision-inbox.ts}` and existing MCP handlers (`mcp/src/knowledge-tools.ts`, `mcp/src/handlers.ts`) without adding any new top-level MCP tool.
- **SDK contracts & client**: Extended `sdk/src/types/knowledge.ts`, `sdk/src/types.ts`, `sdk/src/resources/knowledge.ts`, and `src/lib/clients/projects.ts` (exposing existing `getServiceClient().knowledge`).
- **CLI & daemon**: Modeled `cli/src/knowledge-sync.ts` beside `cli/src/guidance-sync.ts` reusing `defaultGitRunner` (`cli/src/guidance-archive.ts`) and `resolveDelegationApi` (`cli/src/daemon/delegations.ts`). Extended `cli/src/daemon/local-tools-refresh.ts` and `cli/src/charter-block.ts` / `cli/src/guidance-sync.ts`.
- **Web rendering**: Reused `Markdown` (`src/components/ui/components/markdown.tsx`), `MarkdocTreeView` (`src/features/docs/markdoc/render.tsx`), `DecisionChip` popover interaction patterns (`src/features/decisions/decision-chip.tsx`), `DecisionRecordView`, `DecisionLog`, `DecisionInboxView`, `ProjectTabs`, and `DocsHubPage`.

## Work performed and changes

### 0. Note `authorUserId` precedence fix
- `apps/api/src/modules/delivery/delivery.plan-service.ts`: `addBriefNote` now uses `options?.actorUserId ?? body.authorUserId ?? null`.
- `apps/api/src/modules/plans/plan-phases.service.ts` & `apps/api/src/modules/plans/plans.routes.ts`: `addNote` accepts `options?: { actorUserId?: string | null }` and uses `options?.actorUserId ?? input.authorUserId ?? null`; route resolves session user ID (or service `x-actor-user-id`).
- `apps/api/src/modules/delivery/__tests__/delivery.one-brief.test.ts` & `apps/api/src/modules/plans/plan-phases.service.test.ts`: Added tests asserting signed-in `actorUserId` overrides spoofed `body.authorUserId`.

### 1. Parsers, SDK contracts, and API sync/rebind
- `sdk/src/knowledge-files.ts` & `sdk/src/knowledge-files.test.ts`: Added pure classifiers and parsers for `.agents/adr/NNNN-slug.md`, `GLOSSARY.md`, and `GLOSSARY-MAP.md` with exact 1-based line numbers and reasons for parse errors; re-exported via `sdk/src/contracts.ts` and `sdk/src/index.ts`.
- `sdk/src/types/knowledge.ts`, `sdk/src/types.ts`, `sdk/src/resources/knowledge.ts`: Added `KnowledgeSourceKind`, `KnowledgeSourceState`, `glossaryTermSchema.{sourcePath,sourceState}`, `knowledgeSyncInputSchema`, `knowledgeSyncResultSchema`, `knowledgeSourceRebindSchema`, `'git'` provenance + `knowledgeSource` on `decisionSchema`, `'repository'`/`'git'` on `decisionInboxItemSchema`, and `knowledgeSources.sync` / `knowledgeSources.rebind` client methods.
- `apps/api/src/http/errors.ts` & `src/app/api/_lib/error-status.ts`: Added `projects/knowledge-git-owned` (HTTP 409) naming the owning Git file path, and mapped knowledge 409/403 codes in Next.js BFF error status helper.
- `apps/api/src/modules/glossary/glossary.sync.ts` & `glossary.sync.test.ts`: Implemented `syncKnowledgeSources` (idempotent fast-path, stable ID & path & contentHash rename detection, `splitFrom` repository split transfer, ADR Decision + DecisionRevision upsert with `supersededByAdrNumber` linking, GlossaryTerm + GlossaryTermRevision upsert retiring removed terms while preserving history, missing-file marking without deletion, parse error reporting with line & reason marking existing source `conflict`, strict tenant & repository access checks) and `rebindSource` (`PATCH /knowledge-sources/:id`).
- `apps/api/src/modules/glossary/{glossary.service.ts,glossary.controller.ts,glossary.routes.ts}` & `apps/api/src/modules/delivery/delivery.worker-authorization.ts`: Exposed `POST /knowledge-sources/sync` and `PATCH /knowledge-sources/:id`, exposed `sourcePath`/`sourceState` on serialized terms, expanded glossary search `q` to match `context` and `avoid`, and updated `updateTerm` refusal on Git-owned terms to return `projects/knowledge-git-owned` naming the file.
- `apps/api/src/modules/delivery/{delivery.repository.ts,delivery.serializers.ts,delivery.plan-service.ts,delivery.decision-inbox.ts}`: Added `findDecisionKnowledgeSource`, formatted `ADR-NNNN` display IDs, attached `knowledgeSource` on retrieved decisions, refused `updateDecision` on Git-owned decisions with `projects/knowledge-git-owned` naming the file, and included project-scoped Git ADRs in the decision inbox/log. Updated delivery test mocks (`delivery.decision-service.test.ts`, `delivery.test.ts`, `delivery.status-cascade.test.ts`) and added MCP refusal tests (`mcp/src/knowledge-tools.test.ts`, `mcp/src/decisions-tools.test.ts`).

### 2. CLI `eight76 knowledge sync` and daemon trigger
- `cli/src/knowledge-sync.ts`, `cli/src/knowledge-sync.test.ts`, `cli/src/cli.ts`, `cli/src/index.ts`: Added `eight76 knowledge sync` reading files strictly from the default branch via `git ls-tree` and `git show` (ignoring dirty working-tree changes), hashing and parsing them, supporting `--repo`, `--repository`, `--branch`, `--project`, `--split-from`, `--strip-prefix`, `--add-prefix`, `--dry-run`, `--json`, and exiting non-zero with `path:line: reason` on parse errors.
- `cli/src/daemon/local-tools-refresh.ts` & `cli/src/daemon/local-tools-refresh.test.ts`: Added `knowledgeSyncedSha` tracking; when `origin/main` moves with any ADR/glossary change (even outside tool paths or on a dirty working tree), the daemon runs `eight76 knowledge sync --repo <repo> --branch origin/main` and logs failures non-fatally without blocking tools refresh.

### 3. Web screens and glossary hover/tap tooltips
- `src/lib/clients/projects.ts` & `src/app/api/glossary/route.ts`: Exposed `projects.knowledge` and added BFF `GET /api/glossary`.
- `src/features/glossary/{glossary-matcher.ts,glossary-context.tsx,glossary-term-chip.tsx,glossary-annotated-text.tsx,glossary-view.tsx,glossary.test.tsx}`: Implemented longest-term-first whole-word first-occurrence matcher, hover + tap-to-pin + keyboard focus + outside-click + Escape popover chip, and searchable Glossary UI (scope tabs All/Project/Shared, search across term/definition/context/avoid with `"Use X instead of Y."` guidance, retired toggle, Git read-only source path, and Docs/Decisions/Shared links).
- `src/app/(app)/glossary/page.tsx`, `src/app/(app)/projects/[projectId]/glossary/page.tsx`, `src/app/(app)/projects/[projectId]/_components/project-tabs.tsx` (+ test), `src/app/(app)/docs/page.tsx`: Added shared `/glossary` and per-project `/projects/[projectId]/glossary` screens and navigation links.
- `src/components/ui/components/markdown.tsx`, `src/features/docs/markdoc/render.tsx`, `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`: Wired glossary hover/tap tooltips into both Markdown and Markdoc prose while skipping code blocks, inline code, links, and headings.
- `src/features/decisions/{decision-record-view.tsx,decision-log.tsx}`, `src/features/projects/decisions/decision-inbox-view.tsx`, `src/app/(app)/projects/[projectId]/decisions/{page.tsx,[decisionId]/page.tsx}` (+ updated tests): Updated Decisions list and detail screens for concise `bodyMarkdown`, `Considered options`, `Consequences`, `category` and `ADR-NNNN` badges, search filter, Git read-only notices naming the file (hiding Accept/Reject on Git-owned decisions), and glossary hover/tap inside decision prose.

### 4. Guidance and shared charter
- `sdk/src/guidance/contracts.ts` & `contracts.test.ts`: Replaced the `decision` template with the short D05 format (required 1–3 paragraph `Decision`, optional `Considered options`, optional `Consequences`).
- `sdk/src/guidance/charter.ts` & `sdk/src/guidance/index.ts`: Added canonical `ECOSYSTEM_CHARTER_BLOCK` naming the three Git-owned exceptions (`.agents/adr/`, `GLOSSARY.md`, `GLOSSARY-MAP.md`) synced one-way through `eight76 knowledge sync`.
- `sdk/src/guidance/seed.ts` & `sdk/src/guidance/agent-instructions.ts`: Updated `projects/planning-folder`, `projects/progressive-docs`, `projects/workflows`, and `ORCHESTRATOR_INSTRUCTIONS`.
- `cli/src/charter-block.ts`, `cli/src/charter-block.test.ts`, `cli/src/guidance-sync.ts`, `cli/src/index.ts`, `AGENTS.md`: Updated charter checks to fall back to `@876/projects/guidance`, added `syncCharterBlock` wired into `eight76 guidance sync`, and updated this repository's `AGENTS.md` block to match.

### 5. Seed glossaries and promoted ADRs
- In-place `GLOSSARY.md` (22 terms covering 876 Projects, marking uncertain terms for owner review).
- In-place `.agents/adr/0001-*.md` through `.agents/adr/0016-*.md` (16 promoted lasting architectural decisions passing all three tests in short D05 format).
- Monorepo seed drafts under `plans/software-understanding/seed/876/` (`GLOSSARY-MAP.md`, `GLOSSARY.md` with 19 terms, `apps/invoice/GLOSSARY.md` with 19 terms, `packages/billing/GLOSSARY.md` with 19 terms — all read-only researched from `/root/projects/876` without writing there).

## How it works now

1. **Authoring in Git**: Teams write short ADRs in `.agents/adr/NNNN-slug.md` and domain vocabularies in `GLOSSARY.md` (with `GLOSSARY-MAP.md` in monorepos).
2. **Syncing from default branch**: `eight76 knowledge sync` (`cli/src/knowledge-sync.ts`, also invoked by `cli/src/daemon/local-tools-refresh.ts` whenever `origin/main` moves with knowledge file changes) reads files strictly from the default branch Git tree (`git ls-tree` + `git show`), computes SHA-256 hashes, parses them with `sdk/src/knowledge-files.ts`, and POSTs them to `POST /v1/organizations/:orgId/knowledge-sources/sync`.
3. **Server projection & read-only enforcement**: `apps/api/src/modules/glossary/glossary.sync.ts` matches sources by frontmatter `id`, split path (`splitFrom`), exact path, or identical `contentHash` (renames), upserts Decisions (`provenance: 'git'`) and GlossaryTerms (`source: 'git'`) with revision history, marks removed files `missing` without deleting records, and reports malformed files with exact line numbers and reasons while marking existing sources `conflict`. `glossary.service.ts` (`updateTerm`) and `delivery.plan-service.ts` (`updateDecision`) reject edits to Git-owned records with `projects/knowledge-git-owned` (HTTP 409) naming the file path; MCP propagates this error and the web UI renders read-only notices naming the file.
4. **Reading in Projects**: `/glossary` and `/projects/[projectId]/glossary` (`src/features/glossary/glossary-view.tsx`) provide searchable, scope-filtered glossaries with avoided-word guidance and links to Docs/Decisions. Docs (`MarkdocTreeView`, `Markdown`) and Decisions (`DecisionRecordView`, `DecisionInboxView`) wrap prose inside `GlossaryContextProvider` so matching terms render as `GlossaryTermChip` buttons showing definitions on hover, focus, or tap.
5. **First files to read**: `sdk/src/knowledge-files.ts`, `apps/api/src/modules/glossary/glossary.sync.ts`, `cli/src/knowledge-sync.ts`, and `src/features/glossary/glossary-term-chip.tsx`.

## Documentation

No docs were published to 876 Projects (per `04-launch.md`: no MCP calls). Guidance sources in `sdk/src/guidance/` and `AGENTS.md` were updated in place without publishing.

## Contracts added or changed

- SDK exports (`@876/projects` and `@876/projects/contracts`): `classifyKnowledgeFile`, `parseAdrFile`, `parseGlossaryFile`, `parseGlossaryMapFile`, `parseKnowledgeFile`, `normalizeKnowledgePath`, `isIgnoredKnowledgePath`, `KnowledgeSourceKind`, `KnowledgeSourceState`, `knowledgeSyncInputSchema`, `knowledgeSyncResultSchema`, `knowledgeSourceRebindSchema`, `ECOSYSTEM_CHARTER_BLOCK` (`@876/projects/guidance`).
- SDK client methods: `knowledge.knowledgeSources.sync`, `knowledge.knowledgeSources.rebind`.
- API routes: `POST /v1/organizations/:organizationId/knowledge-sources/sync`, `PATCH /v1/organizations/:organizationId/knowledge-sources/:id`.
- API error code: `projects/knowledge-git-owned` (HTTP 409).
- Next.js BFF route: `GET /api/glossary`.
- CLI command: `eight76 knowledge sync` (`cli/src/knowledge-sync.ts`) and `syncCharterBlock` (`cli/src/charter-block.ts`).

## Decisions taken and deviations

- **No MCP calls & no writes to `/root/projects/876`**: Followed `04-launch.md` literally — monorepo glossary seeds were written as drafts under `plans/software-understanding/seed/876/` for the orchestrator/owner to copy into `/root/projects/876`.
- **Canonical charter fallback**: `cli/src/charter-block.ts` previously pointed at a deleted plan path (`plans/ecosystem-docs-engine/guidance/charter-block.md`). Added `sdk/src/guidance/charter.ts` (`ECOSYSTEM_CHARTER_BLOCK`) as the canonical fallback for both `checkCharterBlock` and `syncCharterBlock` (preserving explicit override path / `null` behavior for tests).
- **Glossary term revision separation on split**: Updated `glossary.sync.ts` so changing only `projectId`/repository binding on a repository split updates term metadata without appending a spurious text revision.

## Verification

All commands ran with `PROJECTS_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none` and `unset PROJECTS_EXECUTION_ID PROJECTS_PARENT_EXECUTION_ID PROJECTS_KNOWLEDGE_DB_TESTS`.

| Check / Command | Result | Status |
| --- | --- | --- |
| `pnpm check:instructions` | Passed (57 rule files, 7 indexes, 0 local instruction files) | observed |
| `pnpm check:database` | Passed (`check:database: ok`, 645 baseline violations, 0 new) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects build` | Exit 0 | observed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/knowledge-files.test.ts` | 1 file, 9/9 tests passed (includes parsing all 16 `.agents/adr/*.md`, `GLOSSARY.md`, and 4 `plans/software-understanding/seed/876/` files) | observed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/resources/knowledge.test.ts` | 1 file, 1/1 passed | observed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/guidance/contracts.test.ts src/guidance/seed-cards.test.ts` | 2 files, 38/38 passed | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/glossary/glossary.sync.test.ts` | 1 file, 4/4 passed (double-sync, rename, edit, bad file line/reason, missing, repo split/rebind, read-only refusal, `org_a`/`org_b` isolation) | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.one-brief.test.ts` | 1 file, passed (includes `addBriefNote` `actorUserId` precedence test) | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/plans/plan-phases.service.test.ts` | 1 file, passed (includes `addPhaseNote` `actorUserId` precedence test) | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.decision-service.test.ts` | 1 file, passed | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/software/knowledge.auth.routes.test.ts` | 1 file, passed | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.test.ts` | 1 file, 88/88 passed | observed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.status-cascade.test.ts` | 1 file, 37/37 passed | observed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/knowledge-tools.test.ts` | 1 file, passed (includes Git-owned `glossary_term.update` refusal test) | observed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/decisions-tools.test.ts` | 1 file, 22/22 passed (includes Git-owned `decision.update` refusal test) | observed |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/knowledge-sync.test.ts` | 1 file, 3/3 passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon/local-tools-refresh.test.ts` | 1 file, 8/8 passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/charter-block.test.ts` | 1 file, 3/3 passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/guidance-sync.test.ts` | 1 file, 4/4 passed | observed |
| `pnpm exec vitest run --maxWorkers=1 src/features/glossary/glossary.test.tsx` | 1 file, 3/3 passed (search, avoid guidance, scope tabs, hover & tap & Escape in Markdown and Markdoc) | observed |
| `pnpm exec vitest run --maxWorkers=1 src/features/decisions/decision-record-view.test.tsx` | 1 file, 4/4 passed | observed |
| `pnpm exec vitest run --maxWorkers=1 src/features/decisions/decision-log.test.tsx` | 1 file, 3/3 passed | observed |
| `pnpm exec vitest run --maxWorkers=1 src/features/projects/decisions/decision-inbox-view.test.tsx` | 1 file, 6/6 passed | observed |
| `pnpm exec vitest run --maxWorkers=1 "src/app/(app)/projects/[projectId]/_components/project-tabs.test.ts"` | 1 file, passed | observed |
| `pnpm exec vitest run --maxWorkers=1 "src/app/(app)/docs/page.test.tsx"` | 1 file, passed | observed |
| `pnpm exec vitest run --maxWorkers=1 src/features/docs/markdoc/markdoc-renderers.test.tsx` | 1 file, 32/32 passed | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | Exit 0 (0 errors) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` | Exit 0 (0 errors) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` | Exit 0 (0 errors) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/tsc --noEmit` | Exit 0 (0 errors) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api exec tsc --noEmit` | 246 pre-existing errors (PROJ-162 baseline ~250); 0 errors in new or modified lines | observed |
| `npx eslint <24 changed web files>` | Exit 0 (0 errors) | observed |
| `pnpm --filter @876/projects exec eslint <13 changed sdk files>` | Exit 0 (0 errors) | observed |
| `pnpm --filter @876/projects-api exec eslint <18 changed api files>` | Exit 0 (0 errors, 10 pre-existing unused-var warnings in untouched `delivery.repository.ts` lines 1994–2003) | observed |
| `pnpm --filter @876/projects-mcp exec eslint <2 changed mcp files>` | Exit 0 (0 errors) | observed |
| `pnpm --filter @876/agent-runtime exec eslint <9 changed cli files>` | Exit 0 (0 errors, 2 minor unused-arg warnings in test mock signature) | observed |
| Live DB-backed integration test (`*-db`) and live browser check against running Next.js + API server | Not run — forbidden by `04-launch.md` DATABASE SAFETY rule (`PROJECTS_DATABASE_URL` must stay dummy); hover & tap behavior verified in JSDOM (`glossary.test.tsx`, `decision-record-view.test.tsx`) | not run |

## Out-of-scope edits

None. All changes are within Phase 4 scope in `/root/projects/876-projects`; `/root/projects/876` was never modified (`git -C /root/projects/876 status` unchanged).

## Not done

- **Live browser verification against a running app/DB**: Not run here under `04-launch.md` DATABASE SAFETY; hover, tap-to-pin, outside-click, and Escape behaviors are verified in React Testing Library / JSDOM (`src/features/glossary/glossary.test.tsx`).
- **Publishing guidance / copying monorepo seed drafts into `/root/projects/876`**: Explicitly excluded by `04-launch.md` ("Edit guidance only in this repository's guidance sources; publish nothing" and "Do not commit, push, deploy or touch `/root/projects/876`").

## Notes for the orchestrator

1. **Review & apply monorepo seed drafts**: After owner review (especially items marked `_(Owner to confirm...)_`), move `plans/software-understanding/seed/876/{GLOSSARY-MAP.md,GLOSSARY.md,apps/invoice/GLOSSARY.md,packages/billing/GLOSSARY.md}` into `/root/projects/876` in its own PR.
2. **Publish updated guidance & sync charter**: Once merged, publish the updated guidance artifacts (`templates/decision`, `projects/planning-folder`, `projects/progressive-docs`, `projects/workflows`, `projects/orchestrator-defaults`) and run `eight76 guidance sync` in consumer repositories (including `/root/projects/876`) so their `AGENTS.md` charter blocks pick up the three Git-owned exceptions.
3. **Run initial `eight76 knowledge sync`**: After deploying/rebuilding agent tools (`pnpm agent-tools:build`), run `eight76 knowledge sync --project PROJ` on `876-projects` (and later on `876`) and verify hover/tap in a real browser against staging/local DB.
4. **Update Projects records**: Since this worker made no MCP calls per `04-launch.md`, submit/record the Execution Report and close out Brief `impbrf_eed4cc544e784690944a5a32506cdc94` from the orchestrator session after diff review.
