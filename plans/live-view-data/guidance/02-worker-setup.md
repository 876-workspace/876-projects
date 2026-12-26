# Setup for workers

| Phase | Worktree | Issue |
| --- | --- | --- |
| 1 | `/root/wt/lv-01` on hz-main | PROJ-1377 |
| 2 | `/root/wt/lv-02` on hz-main | PROJ-1378 |
| 3 | `/root/wt/lv-03` on hz-main | PROJ-1378 |
| 8 | `/root/wt/lv-08` on hz-main | PROJ-1381 |
| 5 | `/root/wt/lv-05` on hz-main | PROJ-1380 |
| 6 | `/root/wt/lv-06` on hz-main | PROJ-1414 |
| 4 | `/root/wt/lv-04` on hz-main | PROJ-1379 |
| 11 | `/root/wt/lv-11` on powerhouse | PROJ-158 |

- Work only in your worktree, with absolute paths. Never edit `/root/projects/876-projects` or another phase's worktree.
- Workers started with `eight76` start their session as the launch prompt says. A sub-agent does not start or update a session: its calls would change the orchestrator's (PROJ-158).
- Start your 876 session, when you were started with `eight76`, with `projects_session start`: your Issue, role `agent`, parent `agex_01a2b269f3317353a3f33197e2a5770e`. If 876 refuses a call, keep working and say so in the report. End the session when done.
- The Briefs were written on 2026-12-25 and main has moved by about 250 commits. Where a line number or name no longer matches, find the current code and keep the intent. Name each such change in the report.
- Do the whole phase. Edit and report. Do not commit, push, merge, deploy or launch agents.
- Phases 1 and 2 run at the same time. Phase 1 owns `sdk/src/agent-types.ts`, `sdk/src/agent-session-state.ts` and `cli/src`. Phase 2 owns the other `sdk/src` files its Brief names.
- hz-main has 8 GB. Run only the changed test files, one at a time with `--maxWorkers=1`. Run no typecheck, for any package: the orchestrator runs them on powerhouse. A typecheck of the API used all memory on 2026-12-26 and stopped every agent on the machine. Make no build unless a typecheck needs a package's output. Dependencies are installed. Do not use powerhouse from hz-main.
- Read `AGENTS.md` in the worktree. Finish with the report the Brief names, with the real result of each check and what was not run.
