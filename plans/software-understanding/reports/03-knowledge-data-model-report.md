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
