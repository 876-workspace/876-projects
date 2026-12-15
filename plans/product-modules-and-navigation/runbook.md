# Product modules and simplified navigation runbook

Integration branch: `feat/product-modules-and-navigation` in the Projects repository (pushed to both `raheemja/876-projects` and the `876-workspace/876-projects` mirror). Each phase branches from the integration branch's latest tip and opens one pull request back into it. Nothing merges to `main` until Phase 3 is reviewed; the orchestrator then opens the pull request to `main`.

## Status

| Phase | Name | Issue | Worker | Status | Pull request | Report |
| --- | --- | --- | --- | --- | --- | --- |
| Phase 1 | Module registry fields and resolution | PROJ-822 | Claude Duet | Not started | | |
| Phase 2 | One navigation source for every surface | PROJ-823 | Claude Duet | Not started | | |
| Phase 3 | Advanced modules off by default | PROJ-824 | Claude Duet | Not started | | |
| Phase 4 | Hosted bundling for the new module keys | PROJ-822 | Claude Duet (876 repository) | Not started | | |
| Phase 5 | Modules documentation | PROJ-824 | Local documentation worker | Not started | | |

## Instructions for a cloud agent

Give the cloud agent this, with the phase number filled in:

1. Do all of this work yourself in this session. Never start, delegate to or hand off to Claude Code or any other agent.
2. Clone the Projects repository, check out `feat/product-modules-and-navigation`, and create `feat/product-modules/phase-<N>` from it.
3. Read `plans/product-modules-and-navigation/plan.md`, every file in `decisions/`, the Brief for your phase in `briefs/`, and the reports of earlier phases in `reports/`. The Brief is the specification; where the code disagrees with a Brief's facts, follow the code and record it under Deviations.
4. Run only the tests the Brief lists. Do not run the whole API type check (it has 275 known errors, PROJ-866).
5. Write the report at the path the Brief names, commit it with the code, push, and open one pull request into `feat/product-modules-and-navigation` with the Brief's title.
6. No AI attribution anywhere: no "Generated with" lines, no co-author trailers, no session links, in commits or the pull request.
7. In 876 Projects (browser), move the phase's Issue to In review and comment with the pull request link. Do not merge.

## Orchestrator steps after each pull request

Review the full diff against the Brief, run the listed tests, fix or send a corrective Brief, merge into the integration branch, update this table, re-import the plan (`eight76 plans import plans/product-modules-and-navigation --project PROJ --goal product-modules-and-navigation`).
