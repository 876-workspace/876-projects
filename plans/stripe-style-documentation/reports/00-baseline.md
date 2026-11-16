# Phase 0 report: baseline

2026-11-16 · orchestrator (Claude Opus) · Run `imprun_81e630ef23cb438ea4134ab3491b3a7e`, Issue PROJ-241, Goal `ms_4cf6b10ef47d43d78cc815c3b6bf2ebb`.

## Base and branch

- `feature/releases-and-shared-rules` has merged: `origin/main` = `9e142c0a`.
- `feature/stripe-style-documentation` was branched from `9e142c0a` in the main checkout on hz-main. Plan commit `86ce0dde`, pushed.
- foxy-boxy's `/root/projects/876-projects` checks out the same branch.
- hz-main's tree carries an unrelated uncommitted edit (`docs/architecture/editions-feature-map.md`) and an untracked `plans/releases-and-shared-rules/reports/16-cloud-report.md` from another session. Neither is ever staged by this run.

## Deployed revisions

Not recorded. The owner's screenshots come from `876-projects.vercel.app` and show PR #126's Docs hub, product tabs and set views, so #126 is deployed there. Netlify revisions are checked at Phase 11 before deploy.

## Owner

- 2026-11-16: "Begin implementation." The decisions are taken as accepted (recorded in 876 as D22–D37 on the Run). The four plan §5 choices were not answered, so the plan's defaults stand.
- All phases on Claude Opus. Workers are claude2 Opus at medium effort on hz-main and foxy-boxy.
- "Commit to the relevant branch to keep both machines in sync."

## Confirm-first answers (checked by the orchestrator, not the agy code map)

| Brief | Finding | Change made |
| ----- | ------- | ----------- |
| 01 | No shared layout; each Project page renders `ProjectBreadcrumb` and `ProjectTabs`. The reader routes are listed in brief 01 | Brief 01 gained "Phase 0 findings" |
| 03 | `integration.json`: 22 operations, all with `summary` and `operationId`, no `tags`, no `servers` | D06 label order amended (computed CRUD label before summary); brief 03 updated |
| 04 | No `servers` in the OpenAPI document, so the base URL comes from the configured origin or the path alone | none (brief already allows it) |
| 05 | `compactDocsTemplate` test budget 2400/700; `DOCS_ARCHETYPES` still drives `categoryGroups` | Budget applies to the field list only; archetypes kept, only 'Live' removed; brief 05 updated |
| 07 | `ruleFor` has one caller; the fallback-skip subtlety | Brief 07 updated |

Briefs 02, 04, 06 and 08 are re-checked against the code map before Wave 2.

## Fixtures

`fixtures/screenshot-fixtures.md` (F1–F4), built from the screenshots, because live reads were refused.

## 876 records

- Issue PROJ-241, which depends on PROJ-238, with Goal and goal plan `wpg_aead770d83b743cb9fba3187e9ae4931`, and issue plan.
- Authorization recorded: implement, fix, verify, review and document. No integrate grant, so the Phase 9 step was created without a kind.
- Decisions D22–D37 (plan D01–D16), accepted.
- Steps Phase 0 to Phase 11.
