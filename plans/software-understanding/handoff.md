# Handoff, 2026-11-24 about 05:20 UTC

The owner paused the orchestrator because Claude usage is nearly out. Continue from here, then `runbook.md` (Handoff section) and `plan.md`. The older State paragraph in the runbook is superseded by this file.

## Owner's instructions still in force
- Claude usage is scarce: Neon xhigh implements; a second Neon on another account reviews; the orchestrator reads reviews, checks permission and money code itself, runs checks, commits. Sonnet high sub-agents were allowed at first; then "your usage is finishing too fast". Codex and the other Claude accounts were out.
- Main worktree `/root/projects/876-projects`, branch `feature/software-understanding`. Use both machines.
- File and fix 876 Projects Issues as they appear. Excluded: PROJ-1, 105, 119, 129. PROJ-111 and 159 were reinstated.
- "All approved": every recommended answer and the census recommendations (runbook). Never approved: push, pull request, deploy, production migration.

## Running without Claude when this was written
| What | Where | Ends |
|---|---|---|
| Phase 3 finisher agex_626da8cfb6994120b0ae5a5560ef99fa (agy1 Neon xhigh) | hz-main, main worktree | by itself, or on quota; limit 4 hours |
| Timer proj132-invoice-relaunch, 06:32 UTC, then one agy3 worker (INV-218 to 222) | foxy-boxy, `/root/projects/876`, `fix/invoice-survey-defects` | by itself; limit 4 hours |

Stop them with `eight76 cancel <id>` and `ssh foxy-boxy systemctl stop proj132-invoice-relaunch.timer`. No watcher is left running.

## Done (local commits, not pushed)
- 876-projects: 4ad1e596 rules, UUIDv7, schema check · 5ed284fb phases 1 and 2, table census · 5cec5894 batch A · 680d8226 batch C · 4f971469 Phase 3 base with batch B · one later wip commit, Phase 3 partial.
- 876 on foxy-boxy only: `feature/contract-words` c582cd0c1 (Phase 9 mechanism and customers). Copy it with git before that machine is cleaned.

## Not reviewed
- Both wip commits, beyond the destructive SQL and the presence of the person-only check. Trace that check to a server-verified identity before trusting it.
- Batch B (PROJ-158 session isolation): rerun its MCP suites; read the security change.
- Batch A: accepted on tests and report, diff not read. Batch C: PROJ-107 corrected and 137 tests rerun; the rest of about 2,000 lines unread.
- Phase 1: engine.ts, usage-ledger.ts, quota-parsers.ts, classify.ts not read.
- Phase 9: subscription request schemas and customer request merge were tested, not read line by line.

## Not run
Root (web) typecheck; database suites outside the workers' own runs; full Billing typecheck; migration rehearsal on a production dump; live crash and recovery checks on foxy-boxy; the new launcher is not built or installed anywhere. The API has 252 type errors that predate the branch (PROJ-162).

## Next, in order
1. Read the Phase 3 report; have a Neon on another account review `git diff 5cec5894..HEAD` for security, tenancy, deleted or weakened tests and scope; fix; run the checks above.
2. Review the Invoice worker's report and diff; commit on its branch.
3. Link phase Issues to plan phases so PROJ-113 works; correct `.876/project.json` organization in both repositories (PROJ-137); enable the docs backfill at deploy (`backfill-docs-project-config.ts`, dry run first).
4. With no workers running: `pnpm agent-tools:build`, reinstall the daemon service, live checks on both machines.
5. Phases 5 and 4, then 6, database 3, 11, 8, 7, database 4 and 5, 10, the remaining Phase 9 resources on foxy-boxy, 12, database 6, 13.

## Known traps
- Until PROJ-158 is installed, in-process sub-agents share the orchestrator's MCP connection: give them no MCP calls, and do not trust `projects_session update`. The orchestrator session agex_793a54dfd26d4c7281cc50c3117bee02 may still be open; check and close it.
- On foxy-boxy, agy2 and agy3 cannot read Briefs until PROJ-160 is installed: put the Brief in the checkout and use `eight76 run <profile> … -- "Read <file>"`. `delegate --task` sends only an ID.
- Copy an Issue's exact title into a task; a paraphrase of PROJ-107 was built backwards.
- hz-main ran out of memory with five workers and tests. Two or three workers, one heavy check.
- Comments on Issues fail on hostbox (PROJ-90). The PROJ-100 and PROJ-103 worktrees hold another session's uncommitted work.
- PID 3047213 is a stray test daemon from 2026-11-19, not ours.

## To file
Three API and SDK name mismatches from the Phase 9 report (`staleUnpublishedEvents`; `addon_association_batch`; `price_resolution`); PROJ-107's server part (its report names `issues.service.ts` and `agent-session.repository.ts`); close PROJ-124 as a duplicate of 125.

## Owner decisions waiting
- Should a document-level discount reduce tax? Recommended: yes, across lines, confirmed by an accountant for GCT (INV-5).
- The other 18 unverified Invoice questions: `research/invoice-understanding-survey.md`, section 5. At most five a day.
- Push, pull request, deploy and migrate: ask once, when ready.
