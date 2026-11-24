# Phase 2: Documentation publishes, and every project shows in the docs hub

## Goal
Docs are visibly on for all projects, a refused page says what to fix, and gap lists are readable.

## Issues
PROJ-130, 135, 137.

## Read first
`apps/api/src/modules/docs/docs.units.repository.ts` (`recordRefusal`), `docs.init.ts`, `docs.gaps.ts`, `docs.reads.repository.ts`, `docs.unit-doc-depth.ts`; `src/features/docs/components/docs-hub-data.tsx`, `docs-project-block.tsx`, `docs-data.tsx`; `mcp/src/gateway` projection of `docs_gap`; `cli/src/project-manifest.ts`.

## Work
1. Record a refusal with an allowed actor type; add a database test against the real constraint.
2. A worker with a documentation Brief may call `docs.write` within its scope.
3. The hub lists every readable project. One with no pages shows its name, "No pages yet" and, for maintainers, what is missing. Never invent pages or empty categories.
4. A new project gets its docs configuration on creation. A one-time idempotent backfill covers existing projects and never overwrites configuration or pages.
5. A page published through `docs.write` is readable without a manual change to entity depth or review state.
6. Titles that are paths are refused with a teaching message. List the 10 existing ones for the Phase 10 rewrite.
7. `docs_gap.list` returns entity, name, kind and reason.
8. `projects_context` applies `.876/project.json`; a manifest organization that is not the caller's is reported, not ignored. The orchestrator corrects the manifests.

## Verification
Browser, desktop and phone, light and dark: hub with empty and full projects; a reader sees no maintainer text. Docs database suite. A refused page returns findings.

## Report
`reports/02-docs-publish-and-show-report.md`
