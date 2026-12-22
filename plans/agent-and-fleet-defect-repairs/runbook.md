# Runbook

Workers run on powerhouse with Claude Sonnet at high effort, one per account. The main account is kept for the orchestrator.

| Phase | Worktree | Account | Status |
| --- | --- | --- | --- |
| 1 Pending fix pull requests | proj-repairs-p1 | claude4 | Merged in #550 |
| 2 Context and record reads | proj-repairs-p2 | claude3 | Merged in #547 |
| 3 Run finalize and plan import | proj-repairs-p3 | claude2 | Merged in #551 |
| 4 Session liveness and Run steps | proj-repairs-p4 | claude4, then claude2 | Merged in #553 |
| 5 Fleet views, command help and usage sync | proj-repairs-p5 | claude4, claude3, then claude4 | Running since 17:02 UTC, continued twice after a limit ran out |
| 6 Remaining failing tests | proj-repairs-p6 | claude2 | Running since 16:32 UTC |
| 7 Documentation | proj-repairs-p7 | First free | Waiting for all other phases |
| 8 MCP item references and failing tests | proj-repairs-p8 | claude3 | Merged in #549 |
| 9 Uncommitted API changes | proj-repairs-p9 | claude2 | Merged in #548 |
| 10 API and SDK tests outside delivery | proj-repairs-p10 | claude3 | Merged in #552 |

After the final merge: ask who owns the release, then deploy once, retire foxy-boxy, install the usage-sync script on both machines and rebuild the command line tool.
