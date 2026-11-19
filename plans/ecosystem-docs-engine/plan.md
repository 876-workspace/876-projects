# One ecosystem policy and a Stripe-style documentation engine

Issue: PROJ-250 · Run: imprun_4c1975583ab9458492f3debee8bace18 · Orchestrator session: agex_9659ce2d8e5044dabaf635c551a91a53
Branch: `feature/ecosystem-docs-engine` in `876-projects` (Phase 1 also edits `876`). Started 2026-11-18.

## 1. Summary

Two problems, one plan.

1. **Agents behave differently per repository.** In `876-projects` agents establish presence, use the MCP, write plans in `plans/<slug>/` and import them. In the `876` monorepo they do not: its `AGENTS.md` has one line about 876 Projects, its `.mcp.json` lists only Sentry, its `feature-planning` skill says "the plan folder is the reviewable source; Projects records point at it", and its `docs/` folder (161 files) teaches agents that docs live in the repo. Plan folders are never cleared (705 files in 876, 677 in 876-projects), and old plans get "expanded" instead of a new plan per run.
2. **Docs are not yet Stripe-grade.** The reader has the three-column shell, code panel, tiers and generated collectors, but no scroll-spy, no continuous reference reading, no rich authoring blocks, no Internals/Operations layer for technical detail, and no way to archive or delete pages in bulk. A worker built a separate Astro site (`876/apps/docs`, deployed as 876-docs.vercel.app, deleted 2026-11-18) because nothing said docs live only in 876 Projects.

Outcome: any agent, in any harness, on hz-main or foxy-boxy, in any repository, resolves the same project, policy, plans, decisions and docs standard, finishes with one finalize step that publishes records and cleans up, and every project has Stripe-style docs with usage and technical layers.

## 2. Evidence (2026-11-18)

| Fact | Evidence |
|---|---|
| Monorepo charter lacks presence, delegation and plan rules | `876/AGENTS.md` (74 lines) vs `876-projects/AGENTS.md` "876 work tracking" section |
| Monorepo MCP config has no 876 server | `876/.mcp.json` → only `sentry` |
| Monorepo planning skill makes the repo the authority | `876/.agents/skills/feature-planning/SKILL.md` |
| Guidance falls back to bundled defaults; repo not mapped | `projects_context` → `guidanceDegraded: true`, `GUIDANCE_NOT_RESOLVED`, `REPO_CONTRACT_STALE` |
| Planning-folder and progressive-docs guidance are optional, and defer to "the repository's own layout" | `sdk/src/guidance/seed.ts` slug `projects/planning-folder`; enforcement `optional` |
| Folder removal needs the user's agreement each time, so it never happens | same guide, "Uploading" section |
| README still points to Linear | `876-projects/README.md` |
| No bulk archive/delete of docs pages | `apps/api/src/modules/docs/docs.controller.ts` routes |
| Reader scrolls the active sidebar item into view once, no scroll-spy, no continuous reference | `src/features/docs/components` (DocsMenuActiveScroll, DocsPrevNext) |
| MDX was declined as proposed D13 | `plans/stripe-style-documentation/decisions/D13-no-mdx.md` (status proposed) |
| Last docs publish rejected 115 of 230 pages | `876/plans/communications-documents/reports/docs-publish-report.md` |

## 3. Decisions

| ID | Decision |
|---|---|
| D01 | 876 Projects is the control plane for plans, decisions, docs, guidance and agent lifecycle. Repositories hold code and a short bootstrap. Locked organization rules beat repository workflow text. |
| D02 | `plans/<slug>/` is the one plan-folder convention in every repository: a checklist folder on the feature branch while the work runs. Finalize imports it and deletes it in the same PR. Completed plans are immutable; a new run writes a new plan that links the old one. |
| D03 | Authored docs use Markdoc with an allowlisted, validated tag set, not MDX. Reference structure is generated from source contracts. Supersedes stripe-style-documentation D13. |
| D04 | Every project's docs have four layers: Guides, Reference, Internals, Operations. Technical content reuses reference page formulas. |
| D05 | The reader gets scroll-spy everywhere and a continuous reference mode for API, SDK, CLI and MCP references, with a stable URL per section. |
| D06 | No docs live in any codebase: no standalone docs sites, no `docs/` folders, no plan folders after finalize. Everything in `876/docs`, `876-projects/docs`, `876/apps/docs` and every existing `plans/` folder is rewritten by Gemini into 876 Projects docs for the owning application (or imported as plan records), then deleted from the repos. Pages are archived (reversible) or deleted by maintainers in bulk. |
| D07 | Docs is a module on by default for every project; approval off, publish after validation. Clients, deliveries, time and finance stay optional modules. |
| D08 | One `run finalize` step ends every run: publish records, link PRs, docs check, stop owned children, remove owned clean worktrees and temp files, write a cleanup receipt. |
| D09 | Docs come last in every plan. The Gemini docs writer reads the merged code first, not the plan, then writes Stripe-formula pages, uploads them to 876 Projects, and the plan folder is removed. Done by editing existing guidance (planning-folder, progressive-docs), not adding new guides. |
| D11 | Brief size follows the model: Gemini gets one small Brief per phase chunk (file, function, exact shape, proving command); Claude and Codex get one full implementation Brief per phase. |
| D10 | Routing for this run: implementation on agy4 Claude Sonnet 4.6 (one at a time) until depleted, then claude/claude2 Sonnet medium or Opus low; research, triage and docs on Gemini (agy1-3). |

Full text: `decisions/`.

## 4. Phases

| Phase | Outcome | Depends on | Route |
|---|---|---|---|
| 0a | Research spec: Stripe page formulas (API, SDK/JS, Elements, guides), Internals/Operations formulas, Markdoc tag set, reuse check (Fumadocs, Scalar, Markdoc renderers) against our reader | — | agy Hydrogen xhigh |
| 0b | Inventory ledger: every file in `876/docs`, `876-projects/docs`, `876/apps/docs` and every `plans/*` folder in both repos, mapped to its owning application and 876 Projects project, with the code paths it describes (input to Phase 7 writers) | — | agy Argon high |
| 1 | One ecosystem policy: shared charter block in every repo, MCP config, `.876/project.json` enrollment, existing planning-folder and progressive-docs guidance made required and corrected (no new guides), monorepo planning skill rewritten to the plan-folder convention, parity check | — | orchestrator wording + agy4 Sonnet wiring |
| 2 | `run finalize` workflow and CLI, cleanup receipt record, immutable completed plans, plan.import refuses to extend a completed plan | — | agy4 Sonnet |
| 3 | Docs management: bulk archive/restore/delete API and maintainer UI; docs module default-on with approval off | — | agy Argon high (backend), reviewed |
| 4 | Reader: scroll-spy, continuous reference mode, code panel follows active section, deep links | 0a | agy4 Sonnet → claude Opus low |
| 5 | Markdoc authoring: tag registry, validation with teaching errors in docs.write, renderers, four layers in nav, "Using it / How it's built" toggle, Under the hood links | 0a, 4 | agy4 Sonnet / claude2 |
| 6 | Generated references feed the new components (OpenAPI, TypeDoc, Prisma entities, errors, MCP tools); Markdown export and llms.txt with visibility enforcement | 5 | agy4 Sonnet / claude |
| 7 | Migration: plan folders final-imported as plan records; Gemini writers (one small Brief per application, code first) rewrite every repo doc into Markdoc pages in the owning 876 Projects project; then `876/apps/docs`, both `docs/` folders and every `plans/` folder are deleted; docs enabled on every project | 1, 2, 3, 5, 6 | agy Argon/Hydrogen + orchestrator |
| 8 | Parity proof: same small task in 876, 876-projects and a fresh repo, on two harnesses and both machines; browser check of the reader | 1-7 | orchestrator + Gemini |
| 9 | Last: Progressive Docs for everything this plan touched, written from the merged code; upload, sync, delete this plan folder, finalize | 1-8 | agy Argon/Hydrogen |

Phases 0a, 0b, 2 and 3 start now in parallel (no shared files). Phase 1 wording is the orchestrator's (the user owns agent-facing text; Claude writes it).

## 5. Contracts

- **Plan folder checklist**: `plans/<slug>/` holds `plan.md`, `decisions/`, `briefs/`, `reports/`, `runbook.md` (delegated), optional `research/`; the runbook's status table is the checklist. Finalize imports it and the PR deletes it.
- **Enrollment manifest** `.876/project.json` at each repo root: `{ "organization": "<org id>", "project": "<key>", "profile": "standard-development" }`. `projects_context` and `eight76 doctor` read it; a missing or wrong manifest is a reported error, not a silent fallback.
- **Shared charter block**: text between `<!-- BEGIN:876-ecosystem -->` and `<!-- END:876-ecosystem -->` in every repo's `AGENTS.md`, byte-identical, written once by the orchestrator and synced with `eight76 guidance sync`. `eight76 guidance check --strict` fails on drift.
- **Finalize**: `eight76 run finalize --run <id> [--pr <url>] [--dry-run]` and workflow `run.finalize`. Steps idempotent; receipt resource `cleanup_receipt` on the Run with `steps[{name,status,detail}]`, `remaining[]`, `recovery`.
- **Plan immutability**: a Plan whose Run is completed is read-only; `plan.import` on it returns `plan/completed` with the hint to create a new plan with `supersedes: <planId>`.
- **Docs archive**: `archivedAt`, `archivedBy` on pages; reader hides archived; `docs.archive`, `docs.restore`, `docs.delete` (confirm, maintainer only) accept up to 100 page ids or a filter.
- **Markdoc**: tags and attributes defined once in `sdk/src/docs-markdoc/schema.ts`, shared by API validation and the web renderer. Unknown tags or attributes fail `docs.write` with a message naming the allowed set.

## 6. Risks

- Disk on hz-main is at 86%; heavy web builds (about 6 GB heap) run on foxy-boxy or one at a time.
- `876-projects` main tree had uncommitted edits from another session (`plans/mcp-tool-surface/plan.md`, `09-deploy-cloud` brief/report, `scripts/agent-tools/fleet-reap.sh`); they ride along uncommitted and are never committed by this run.
- agy4 Claude quota is small; one Claude-model worker at a time.

## 7. Resume

Read `runbook.md` §Status. Each phase has a Brief in 876 Projects (ids in the runbook). Workers never commit; the orchestrator reviews and commits per phase.
