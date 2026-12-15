# Runbook: My Work and Inbox overhaul

Planning branch `plan/my-work-and-inbox` from `origin/main` `8b3cb440a` (raheemja/876-projects). Implementation runs later from the integration branch `feat/my-work-and-inbox`, cut from this branch. Each phase is a stacked PR into it. One PR from `feat/my-work-and-inbox` to `main` when Phases 1–9 are merged. Phase 10 (docs) is a separate PR. No deploy until all code phases are merged (one deploy at the end, by the Projects release owner).

## Status

| Phase | Issue | Brief | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Condensed My Work layout | PROJ-874 | 01 | Duet | none | Not started |
| 2 My Work aggregate with Today sections | PROJ-875 | 02 | Duet | none | Not started |
| 3 Inbox item states, reasons and agent kinds | PROJ-876 | 03 | Duet | none | Not started |
| 4 My Work views and the Today view | PROJ-877 | 04 | Duet | 1, 2 | Not started |
| 5 Inbox view inside My Work | PROJ-878 | 05 | Duet | 3, 4 | Not started |
| 6 Issues and Activity views | PROJ-879 | 06 | Duet | 4 | Not started |
| 7 Personal My Work layout | PROJ-880 | 07 | Duet | 4, 5, 6 | Not started |
| 8 Agent requests, approvals and review | PROJ-881 | 08 | Duet | 3, 5 | Not started |
| 9 Attention badge and push | PROJ-882 | 09 | Duet | 5 | Not started |
| 10 Documentation | PROJ-883 | 10 | Gemini Hydrogen | 1–9 merged | Not started |

## Duet prompt for each phase

> Implement Phase N of `plans/my-work-and-inbox` in raheemja/876-projects. Read `plan.md`, every file in `decisions/`, and `briefs/NN-*.md`. Do the work yourself; never delegate to Claude Code. Work straight through. Branch from `feat/my-work-and-inbox`, open one PR into it, write the report the Brief names, and attach the screenshots.

## Review checklist (orchestrator)

- full diff read
- the Brief's checks re-run
- screenshots compared with D15
- the Issue moved to In review when the PR opens and to Done when it merges
