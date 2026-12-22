# Runbook

Workers run on powerhouse with Claude Sonnet at high effort, one per account. The main account is kept for the orchestrator.

| Phase | Worktree | Account | Status |
| --- | --- | --- | --- |
| 1 Pending fix pull requests | proj-repairs-p1 | claude4 | Running |
| 2 Context and record reads | proj-repairs-p2 | claude3 | Merged in #547 |
| 3 Run finalize and plan import | proj-repairs-p3 | claude2 | Running |
| 4 Session liveness and Run steps | proj-repairs-p4 | First free | Waiting for 1 |
| 5 Fleet views, command help and usage sync | proj-repairs-p5 | First free | Waiting for 1 |
| 6 Remaining failing tests | proj-repairs-p6 | First free | Waiting for 1 to 5 and 10 |
| 7 Documentation | proj-repairs-p7 | First free | Waiting for 6 |
| 8 MCP item references and failing tests | proj-repairs-p8 | claude3 | Merged in #549 |
| 9 Uncommitted API changes | proj-repairs-p9 | claude2 | Merged in #548 |
| 10 API and SDK tests outside delivery | proj-repairs-p10 | claude3 | Running |

After the final merge: ask who owns the release, then deploy once, retire foxy-boxy, install the usage-sync script on both machines and rebuild the command line tool.
