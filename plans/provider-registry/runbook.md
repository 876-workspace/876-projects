# Provider registry runbook

Integration branch: `feat/provider-registry` in the Projects repository (pushed to both `raheemja/876-projects` and the `876-workspace/876-projects` mirror). Each Projects phase branches from the integration branch's latest tip and opens one pull request back into it. Phase 2 is a pull request into 876 `main`, kept as a draft until release. Nothing merges to Projects `main` until Phases 1 to 4 are reviewed and Phase 2 is ready (plan section "Release coupling").

## Status

| Phase | Name | Issue | Worker | Status | Pull request | Report |
| --- | --- | --- | --- | --- | --- | --- |
| Phase 1 | Provider registry by registered id | PROJ-825 | Claude Duet | Not started | | |
| Phase 2 | 876 provider package on the registry | PROJ-826 | Claude Duet (876 repository) | Not started | | |
| Phase 3 | Private names out of public code | PROJ-825 | Claude Duet | Not started | | |
| Phase 4 | Standalone build and boundary check in CI | PROJ-827 | Claude Duet | Not started | | |
| Phase 5 | Provider authoring documentation | PROJ-827 | Local documentation worker | Not started | | |

## Instructions for a cloud agent

Give the cloud agent this, with the phase number filled in:

1. Do all of this work yourself in this session. Never start, delegate to or hand off to Claude Code or any other agent.
2. Clone the repository the Brief names. For Projects phases, check out `feat/provider-registry` and create `feat/provider-registry/phase-<N>` from it.
3. Read `plans/provider-registry/plan.md`, every file in `decisions/`, your phase's Brief in `briefs/`, and earlier reports in `reports/`. The Brief is the specification; where the code disagrees with a Brief's facts, follow the code and record it under Deviations.
4. Run only the tests the Brief lists. Do not run the whole API type check (275 known errors, PROJ-866).
5. Write the report at the path the Brief names, commit it with the code, push, and open one pull request with the Brief's title into the branch the Brief names.
6. No AI attribution anywhere: no "Generated with" lines, no co-author trailers, no session links.
7. In 876 Projects (browser), move the phase's Issue to In review and comment with the pull request link. Do not merge.

## Orchestrator steps

After each pull request: review the full diff against the Brief, run the listed tests, fix or send a corrective Brief, merge into the integration branch, update this table, re-import (`eight76 plans import plans/provider-registry --project PROJ --goal generic-provider-registry`). Before Phase 4 merges, file the Issue for MCP and CLI credential naming and put its key in the allowlist. At release, follow the plan's release coupling steps.
