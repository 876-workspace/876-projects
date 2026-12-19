# Runbook: Adaptive layer in 876 Projects

Planning branch `plan/projects-adaptive-layer` from `origin/main` `39e441505` (raheemja/876-projects). Implementation runs from the integration branch `feat/projects-adaptive-layer`, cut from this branch. Each phase is a stacked PR. One PR from `feat/projects-adaptive-layer` to `main` when Phases 1 to 7 are merged. Phase 8 (documentation) after that. One Projects deploy at the end, by the Projects release owner.

Console source: 876-workspace/876 `e846551a3` (D03).

## Status

| Phase | Issue | Brief | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Adaptive foundations and gallery | PROJ-978 | 01 | Duet | none | Not started |
| 2 Overlays, actions, page header and form helpers | PROJ-979 | 02 | Duet | 1 | Not started |
| 3 Phone shell | PROJ-980 | 03 | Duet | 2 | Not started |
| 4 Resource lists and work lists | PROJ-981 | 04 | Duet | 3 | Not started |
| 5 Record pages | PROJ-982 | 05 | Duet | 4 | Not started |
| 6 Remaining pages and deletions | PROJ-983 | 06 | Duet | 5 | Not started |
| 7 PWA prompts and performance data | PROJ-984 | 07 | Duet | 3 | Not started |
| 8 Documentation | PROJ-985 | 08 | Gemini Hydrogen | 1 to 7 merged | Not started |

## Duet prompt for each phase

> Implement Phase N of `plans/projects-adaptive-layer` in raheemja/876-projects. Read `plan.md`, every file in `decisions/`, the files in `reference/console-plan/` the Brief names, and `briefs/NN-*.md`. Do the work yourself; never delegate to Claude Code. Work straight through. Branch from the previous phase branch, open one PR into it, write the report the Brief names, and attach the screenshots.

## Review checklist (orchestrator)

- full diff read, including every copied file against Console `e846551a3`
- `SOURCE.md` lists every difference
- the Brief's checks re-run
- screenshots compared for layout (D04: colours do not change)
- the phase Issue moved to In review when the PR opens and to Done when it merges
