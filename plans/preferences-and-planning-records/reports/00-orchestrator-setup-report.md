---
brief: 00-orchestrator-setup
status: partial
result: Plan, decisions, all agent-facing text, runbook, shared rules, watcher and Wave 1 briefs 01–04a written; remaining briefs listed for the next session.
worker:
  harness: claude-code
  account: claude2
  model: claude-opus-5-5
  effort: high
started: 2026-11-09T00:00:00Z
ended: 2026-11-09T23:59:00Z
attempt: 1
---

# Phase 0 report: Orchestrator setup

## Outcome

Partial, by design. Everything an implementer needs for Phases 01, 02 and 03 and for brief 04a exists. The rest of Wave 1's child briefs (04b–04e, 13a–13c, 14a) and the Wave 2/3 phase briefs are listed in `plan.md` §20 for the next orchestrator session. All agent-facing text for every phase is written now, so no worker ever writes instructions (D17).

## Work performed

- Surveyed `main` (`d3e32251`) and the 876 monorepo for preferences, guidance, the AI catalog, decisions, briefs, reports, usage, editions and attribution (plan §2).
- Read T3 Code's usage implementation through the GitHub API (plan §10.1).
- Verified Codex 0.167 goals (`create_goal`, no `codex exec` flag) and Claude Code's Ultracode keyword trigger from the installed binaries.
- Compared the Codex draft and merged its stronger points (plan §3).
- Recorded decisions D01–D18.
- Wrote the run's folder: plan, runbook, shared rules, `guidance/`, briefs, and the watcher.
- Wrote `docs/architecture/editions-feature-map.md` and the `AGENTS.md` routing row (D18).
- Closed monorepo PR #942 (its commits were already on `main`); #941 was already merged.

## Changes

| Path                                                                                  | Change                                                                         |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `plans/preferences-and-planning-records/plan.md`                                      | Plan revision 3 with orchestrator handoff notes (§20)                          |
| `plans/preferences-and-planning-records/runbook.md`                                   | Workers, order, parallel work, launch, review/commit protocol, status, records |
| `plans/preferences-and-planning-records/decisions/D01–D18`                            | One file per decision                                                          |
| `plans/preferences-and-planning-records/guidance/*`                                   | All agent-facing text for the run                                              |
| `plans/preferences-and-planning-records/briefs/00-shared-rules.md`                    | Shared rules with the attribution front matter for reports                     |
| `plans/preferences-and-planning-records/briefs/01*, 02*, 03*, 04-decisions.md, 04a-*` | Phase and child briefs                                                         |
| `plans/preferences-and-planning-records/tools/report-watch.sh`                        | Report and idle watcher (adapted from agent-delegation)                        |
| `docs/architecture/editions-feature-map.md`                                           | Shared / Community-only / Cloud-only map                                       |
| `AGENTS.md`                                                                           | Routing row for edition placement                                              |

## Decisions taken and deviations

- Model guidance is Cloud-only through the `modelGuidance` capability (D15, user decision). It has three levels (developer, family, model) and is named "model guide" (user, 2026-11-09).
- Profiles, edition locks and the definitions extension slot moved from Phase 01 to a new Phase 16, because nothing needs them yet.
- Child briefs for Waves 2 and 3 are written just in time against real code, so that every named function exists.
- The Goals feature filter would hide templates and harness guides when Goals are off. Phase 03b exempts those kinds.

## Verification

| Command                                                                | Result                              | Observed / not run / could not run here |
| ---------------------------------------------------------------------- | ----------------------------------- | --------------------------------------- |
| `bash -n plans/preferences-and-planning-records/tools/report-watch.sh` | syntax OK                           | observed                                |
| `pnpm check:instructions`                                              | see the commit step of this session | observed at commit time                 |
| Code tests                                                             | none: no product code changed       | not run                                 |

## Out-of-scope edits

`AGENTS.md` (one routing row) and `docs/architecture/editions-feature-map.md`, both required by D18.

## Not done

See `plan.md` §20 "Still to write": child briefs 04b–04e, phase 13 with 13a–13c, phase 14 with 14a, phase briefs 05–12 and 16, and the 876 storage copy.

## Notes for the orchestrator

Start from `plan.md` §20, then `runbook.md`. The user can launch **01a** on agy2 now.
