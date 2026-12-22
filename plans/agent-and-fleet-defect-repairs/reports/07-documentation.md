# Document the repaired agent and fleet behaviour

Phase 7 · PROJ-1166

## Summary

Thirteen pages are written under `reports/07-pages/`: nine topic pages and four software overview pages. None is published. All of them are new pages as far as could be seen, because page titles showed only one related page and no page text could be read. 876 refused this worker's credential for documentation reads and for `docs.check`, so the documentation check has not run.

## Changes

### PROJ-1166: the documentation did not describe the repaired behaviour

- **Cause.** Phases 1 to 5 and 8 to 10 changed behaviour, and no documentation page describes it.
- **Fix.** One page for each subject in the Brief, each with its target and unit key at the top:

| Subject                                      | Page                             |
| -------------------------------------------- | -------------------------------- |
| Context call and record calls                | `01-context-and-record-calls.md` |
| Finalizing a Run                             | `02-finalize-a-run.md`           |
| Plan import                                  | `03-import-a-plan.md`            |
| Run step progress                            | `04-run-step-progress.md`        |
| Session lifetime                             | `05-session-lifetime.md`         |
| Live view tree                               | `06-live-view.md`                |
| Fleet accounts                               | `07-fleet-accounts.md`           |
| Retiring a machine                           | `08-retire-a-machine.md`         |
| Usage collection                             | `09-usage-collection.md`         |
| Overviews of `apps/api`, `cli`, `mcp`, `sdk` | `10` to `13`                     |

## Statement sources

Each page ends with a Sources list. The main statements rest on these places.

| Page | Statements                                                         | Code                                                                                                                  |
| ---- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| 01   | Sections, Fleet and Quota by role, 8,000 character limit           | `mcp/src/gateway/context.ts` (`buildContext`, `handleContext`, `dropDataToFit`, `roleOf`)                             |
| 01   | Issue search, Goal members, Run Decisions, item `ref`, `fields`    | `gateway/read.ts`, `goal-members.ts`, `listDecisionsForRun`, `gateway/write.ts` (`inputFor`), `gateway/projection.ts` |
| 02   | Merge confirmation, steps, documentation list                      | `delivery.run-finalize.ts`, `delivery.run-finalize-report.ts`                                                         |
| 02   | Which Briefs close, blockers, held phases                          | `delivery.run-finalize-briefs.ts`, `delivery.completion.ts`                                                           |
| 03   | Renamed folder, `--continues`, `--supersedes`, `Held:`, Issue text | `delivery.plan-import.ts`, `delivery.plan-import-continuation.ts`, `briefHeldReason`, `planIssueText`                 |
| 04   | Step triggers and the statuses that do not move                    | `delivery.status-cascade.ts`, `development-links.webhook.ts`                                                          |
| 05   | Activity, the four silence limits, reopening                       | `agent-session.activity.ts`, `agent-session.repository.ts`, `delivery.execution-sweep.ts`                             |
| 05   | Rebinding after resume, ending an earlier session                  | `cli/src/integration/hook-run.ts`, `mcp/src/agent-session-tools.ts`                                                   |
| 06   | Tree, replaced copies, who sees details                            | `sdk/src/live-view.ts`, `agent-session.mapper.ts` (`replacements`), `agent-session.controller.ts`                     |
| 07   | Grouping rule, which reading wins, status                          | `sdk/src/account-identity.ts`                                                                                         |
| 08   | What retiring does                                                 | `retireMachine` in `delivery.machine-repository.ts`, `delivery.retired-machine.test.ts` (test names)                  |
| 09   | Results, exit codes, time limits, script                           | `cli/src/daemon/usage-collect.ts`, `cli/scripts/usage-sync-worker.mjs`                                                |

These statements come from the phase reports and were not checked again in the code:

- Page 02 and 03: plan import creates no phase Issue links; a completed Run with held phases can't be imported again; a batched import supersedes after the first batch; a superseded Plan's Run stays open.
- Page 04: an Issue already Done at import does not complete the step; reopening an Issue does not reopen the step.
- Page 05: which Issue a hook-started session is on.
- Page 07: the list of views that use the grouping rule, and where the short reference works.
- Page 09: oldest readings are read first, and the list of read-only commands.
- Page 11: the worktree and Codex sign-in statements.

## Changed files

- `plans/agent-and-fleet-defect-repairs/reports/07-pages/` (13 files, new)
- `plans/agent-and-fleet-defect-repairs/reports/07-documentation.md` (new)

No code changed.

## Verification

| Check                                                                                                                                                                                            | Result                                                                              | Observation                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `--help` from this branch's sources for `usage collect`, `usage`, `live`, `fleet status`, `fleet retire`, `fleet drain`, `plans import`, `run finalize`, `accounts keepalive`, `cancel`, `check` | All printed usage with the documented options and exited without doing anything     | Observed. Run as `tsx src/bin.ts` with an empty home and environment |
| Every path in the pages' Sources lists exists                                                                                                                                                    | Passed                                                                              | Observed, before Prettier changed only layout                        |
| `pnpm exec prettier --check` on the pages                                                                                                                                                        | Passed                                                                              | Observed                                                             |
| `eight76 docs coverage --project PROJ --json`                                                                                                                                                    | All totals 0 and no publications listed, so it named no open page                   | Observed                                                             |
| `eight76 docs check --changed --project PROJ`                                                                                                                                                    | "No documentation changes are required"; it checked only the first 200 of 266 paths | Observed                                                             |
| `docs.check` workflow                                                                                                                                                                            | Refused: "project is outside the authorized scope"                                  | Not run                                                              |
| Command examples against the live service, including `--dry-run`                                                                                                                                 | Not run                                                                             | Not run                                                              |
| Tests and typechecks                                                                                                                                                                             | No code changed                                                                     | Not run                                                              |

## Deviations

- The Brief says to update existing pages. No page text could be read, so every page is written as a new one. The orchestrator should compare `05-session-lifetime.md` with "Why a session ended" before publishing.
- The overview pages to write were taken from the phase 4, 5 and 8 reports, because the coverage command named none.
- Command help was checked against the branch's sources. The installed `eight76` is older and has neither `usage collect` nor `live`.

## Known limitations

- The overview pages describe only what changed in these phases, not each whole package.
- A comment in `sdk/src/live-view.ts` says the web page reads the live view projection. No caller was found under `src/`, so page 06 does not say the web page uses it.

## 876 problems

- `docs_publication.get` and `docs.check` were refused. An access request for `documentation.read` on PROJ-1166 is pending (`dlar_01a29f04fab971089ece05ea48cb1e6a`).
- `projects_context` with seven paths returned the same glossary block seven times and no pages.
- Every `eight76` command warns that offline execution `offline-33b197c4-8837-45c6-94af-45d97e608010` is pending with no parent. It was not synced.
