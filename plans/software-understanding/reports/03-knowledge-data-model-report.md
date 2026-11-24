# Phase 3 report: knowledge data model (partial; Neon worker continues)

## Done
- Schema: `apps/api/prisma/schema/knowledge.prisma` (statements, statement revisions, examples, settings, lifecycle states and transitions, behaviour changes, glossary terms and revisions, knowledge sources, walkthroughs and steps, docs page reads, Brief revisions) plus edits to software, delivery, plans, project, docs, issue and tenant schemas (§5 extended models). Prefixes added in `platform/ids.ts`.
- Migration `20261124120000_knowledge_data_model`: rehearsed on a throwaway Postgres 17 with seeded rows (chain of three Briefs folded into one Brief with 3 revisions, notes, executions and dependencies repointed, decision bodies joined, slugs, member tenants). Unlinked extra Briefs in a phase become children of the earliest; remaining `superseded` Briefs become `completed`. No drift remains in my objects. The production-dump rehearsal is the orchestrator's.
- `pnpm check:database`: ok, baseline only shrank (656 to 645).
- Server rules (`modules/software/knowledge.*`): person-only agreed, rejected, reviewed, confirmed; differs needs an Issue; question needs a recommended answer; statement text change clears reviewed; every change writes a revision; optimistic revision check; derived verified (passing Verification of the statement, newer than its last change, no stale bound code); audit events on the activity log; private projects hidden (`not found`). Same rules as DB CHECKs.
- Modules `behaviour`, `glossary`; routes mounted in `http/routes.ts`; per-entity `understanding` read model; SDK `types/knowledge.ts` and `resources/knowledge.ts` (`client.knowledge`); verifications accept `subject` statement or example.
- Decision body (`bodyMarkdown`, `category`, `adrNumber`) and Brief lineage removal (`predecessorBriefId`, `lineageKind`, `continuationReason`, `superseded` gone; one top-level Brief per phase enforced, edits write `BriefRevision`, Executions record `briefRevisionId`) with callers updated in API, SDK, MCP schemas and tests.
- Tests: `knowledge.integration.test.ts` (6 pass: person-only, differs, question, DB constraints, second organization, private project, example confirm, derived verified); run with `pnpm --filter @876/projects-api test:knowledge-db` and `PROJECTS_TEST_DATABASE_URL`. SDK tsc clean, 5 touched SDK suites pass; MCP tsc shows only earlier errors; API tsc has no new errors beyond the 252 baseline (verified by diff against a HEAD export).

## Continuation progress (Neon worker)

### Step 1: Server-verified person enforcement and auth tests — DONE
- Audited `apps/api/src/http/session-auth.ts`, `apps/api/src/http/internal-auth.ts`, `apps/api/src/modules/software/knowledge.{actor,statements,parts,controller,routes}.ts`, `apps/api/src/modules/behaviour/behaviour.service.ts`, `apps/api/src/modules/glossary/glossary.service.ts`, and `apps/api/src/modules/delivery/delivery.worker-authorization.ts`.
- Verified `actorFromRequest` grants `kind: 'person'` exclusively from a Core-verified session (`getSessionPrincipal(res)` whose `organizationId === req.params.organizationId`) and never from `x-actor-user-id` or request bodies; service tokens and `pjdt_` worker delegation tokens cannot elevate to `person`, even when paired with forged headers or a simultaneous bearer session.
- Tightened `apps/api/src/modules/software/knowledge.statements.ts` so non-persons cannot overturn a `rejected` statement (matching `agreed`), and tightened `apps/api/src/modules/delivery/delivery.worker-authorization.ts` so `GET /glossary-terms/:id` enforces shared or granted-project scope for workers.
- Expanded `apps/api/src/modules/software/knowledge.auth.routes.test.ts` to cover `POST`/`PATCH` for statements (`agreed`, `rejected`, `reviewed`, `reviewed: false`, overturning `rejected`), examples (`confirmed`, `confirmed: false`), behaviour changes (`reviewed`, `surprised`), glossary terms (`agreed`), dual service+session auth, cross-project worker term denial, and strict-body rejection of forged actor fields across all four resources.
- Check: `pnpm --filter @876/projects-api exec vitest run src/modules/software/knowledge.auth.routes.test.ts --maxWorkers=1` — Passed (4/4 tests, observed).

### Step 2: Migration `20261124120000_knowledge_data_model` rehearsal and DB checks — DONE
- Started a fresh throwaway `postgres:17-alpine` container (`proj-p3-rehearsal-*`, removed immediately on exit; zero leftover containers verified via `docker ps -a`).
- Applied all 233 pre-Phase-3 migrations in order, seeded realistic rows across two tenants (`ten_a`, `ten_b`) and three projects (`prj_a1`, `prj_a2`, `prj_b1`) covering: a 3-hop same-phase successor Brief chain (`brf_c1 -> brf_c2 -> brf_c3`), a 2-hop Tenant B chain (`brf_b1 -> brf_b2`), a child Brief of a folded Brief (`brf_child`), a cross-phase successor Brief (`brf_p2` — must stay separate), two unlinked top-level Briefs in a shared phase across two Runs (`brf_sh1`, `brf_sh2` — second becomes child of earliest), a standalone `superseded` Brief (`brf_sup_only` -> `completed`), duplicate & unique polymorphic Brief links (`decision_references`, `software_entity_links`, `plan_associations`, `docs_page_links`), `projects_run_dependencies` (self-loop after fold, duplicate after fold, and bidirectional cross-project dependencies between `prj_a1` and `prj_a2`), cross-project `projects_software_entity_relations`, `projects_project_dependencies`, 4-part Decision and DecisionRevision body joins, colliding `SoftwareEntity` slugs, and `ProjectMember` `tenant_id` backfill.
- Applied `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql` inside `--single-transaction`: succeeded with zero errors.
- Verified exact before/after row counts and SQL assertions:
  - `projects_briefs`: 11 → 8 (3 same-phase successors folded; `brf_c1` at rev 3, `brf_b1` at rev 2, `brf_p2` separate at rev 1, `brf_child.parent_brief_id = brf_c1`, `brf_sh2.parent_brief_id = brf_sh1`, `brf_sup_only.status = 'completed'`)
  - `projects_brief_revisions`: 0 → 11 (one per original Brief row, `impbrfr_<32 hex>` UUIDv7)
  - `projects_executions`: 5 → 5 (all repointed to surviving roots and exact `brief_revision_id` for revisions 1/2/3 and 1/2)
  - `projects_phase_notes`: 1 → 4 (+3 continuation notes)
  - `projects_run_dependencies`: 5 → 3 (1 self-loop dropped, 1 post-fold duplicate dropped, 2 cross-project dependencies repointed and preserved)
  - `projects_project_dependencies`: 1 → 1; `projects_software_entity_relations`: 1 → 1 (`confidence = 'confirmed'`)
  - `projects_decisions`: 2 → 2; `projects_decision_revisions`: 2 → 2 (`body_markdown` paragraph-joined, old columns dropped)
  - `projects_decision_references`, `projects_software_entity_links`, `projects_plan_associations`, `projects_docs_page_links`: each 3 → 2 (1 duplicate dropped, 1 unique repointed)
  - `projects_project_members`: 3 → 3 (`tenant_id` backfilled per project); `projects_verifications`, `projects_delivery_events`, `projects_execution_launch_provenance`, `projects_review_findings`, `projects_run_dispatch_items`: each 1 → 1 (repointed to `brf_c1`, zero dangling Brief refs).
- Checks (observed):
  - `PROJECTS_KNOWLEDGE_DB_TESTS=1 PROJECTS_TEST_DATABASE_URL=... pnpm --filter @876/projects-api test:knowledge-db` — Passed (6/6 tests).
  - `pnpm check:database` — Passed (`ok (645 known violations in the baseline)`).

### Step 3: API and MCP unit suites — DONE
- **Production fixes discovered while running suites:**
  - `apps/api/src/modules/delivery/delivery.plan-service.ts`: fixed `createBrief` passing an empty `[]` `lineageSeedIds` to `computeOverlapWarnings` instead of `row.parentBriefId ? [row.id, row.parentBriefId] : [row.id]`, which broke parent/sibling lineage exclusion on child Brief creation.
  - `mcp/src/knowledge-tools.ts`: added `requireReadCapability(config, 'software.read', { projectId })` on project-scoped read handlers and `glossary_term.get` post-fetch project check; surfaced `nextCursor` on `lifecycle.list`; split capability vs project-scope enforcement in `glossary_term.create` so workers remain denied on shared (no-project) terms while `projects_describe` and dispatch stay aligned.
  - `mcp/src/gateway/projection.ts`: added `'statement'` to `KEEP` and `recordLine`.
  - `mcp/src/schemas.ts`: preserved `bodyMarkdown` description on `decisionsCreateSchema` and `decisionsUpdateSchema` under Zod v4 `.optional()`.
- **Fixture & test updates (only where Phase 3 intentionally changed contracts, plus fixing broken assertions from `4388b88a`):**
  - `apps/api/src/modules/delivery/__tests__/{delivery.brief-context,delivery.decision-approval,delivery.phase-service,delivery.plan-overlap}.test.ts`, `apps/api/src/modules/docs/__tests__/docs.undecided.test.ts`, `apps/api/src/modules/projects/__tests__/project-reads.routes.test.ts`.
  - `mcp/src/handlers.test-fixtures.ts`, `mcp/src/operations/registry.test.ts`, `mcp/src/gateway/security.test.ts` (fixed `4388b88a` mocks/schemas/real `reader` principal/`org_other` and added worker shared/foreign glossary term denial assertions).
- **Checks (observed, `--maxWorkers=1`):**
  - API `delivery`: 82/82 files passed (1151/1151 tests).
  - API `plans`: 14/14 files passed (104 passed, 1 skipped).
  - API `docs`: 41/41 files passed (446/446 tests).
  - API `projects`: 8/8 files passed (122/122 tests).
  - API `issues`: 13/13 files passed (297/297 tests).
  - API `releases`: 8/8 files passed (92/92 tests).
  - MCP suites (all suites from `fix-batch-b-report.md` plus `knowledge-tools`, `software-tools`, `decisions-tools`, `planning-tools`, `operations/registry`, `gateway/{describe,write,reachability,summaries}`): 23/24 files passed (334/334 tests; `review-tools.test.ts` verified with `PROJECTS_EXECUTION_ID` unset); `src/agent-session-tools.test.ts` had 27/29 passed with the same 2 pre-existing unrelated failures already recorded in `fix-batch-b-report.md` (`.876/project.json` org mismatch and `WORKER_INSTRUCTIONS` 493 > 480 word budget).

## Not done (for the Neon worker)
1. MCP resources (`statement`, `example`, `setting`, `lifecycle`, `glossary_term`, `behaviour_change`, `knowledge_source`): add to `mcp/src/operations/catalog.ts`, `tool-policy.ts`, a tools file beside `software-tools.ts`, `gateway/summaries.ts`; `projects_context` agreed rules and terms.
2. Work item 6: statements from business-rule pages, render pages from them, `docs.undecided` and `docs.known` read undecided statements, extend `docs.why`, `docs.changes`, `software.change-tour`.
3. Walkthrough and page-read tables exist; no API.
4. Project `visibility` is not yet exposed in the project API or SDK; ProjectMember role `editor` is accepted.
5. Worker credentials get no access to the new routes (default deny).
6. Not run: full delivery, plans, docs and projects database suites; many delivery unit tests with old fixture fields (`rationaleMarkdown`, lineage) still need a pass; root `tsc` for screens not run.
7. Phase-only Briefs (no Run) are guarded with `projects/brief-run-required`; Phase 5 opens them.

## Outside the allowed list
`src/**` minimal edits (decision card, record view, inbox view, run detail panel, resolve route, their tests, plan-map test). `cli/src/plans.ts` still reads removed Decision fields as optional. MCP `schemas.ts` and its tests edited.
