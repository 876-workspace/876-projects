# Runbook

Workers run on powerhouse with Claude Sonnet at high effort, one per account. The main account is kept for the orchestrator.

| Phase | Worktree | Account | Status |
| --- | --- | --- | --- |
| 1 Pending fix pull requests | proj-repairs-p1 | claude4 | Merged in #550 |
| 2 Context and record reads | proj-repairs-p2 | claude3 | Merged in #547 |
| 3 Run finalize and plan import | proj-repairs-p3 | claude2 | Merged in #551 |
| 4 Session liveness and Run steps | proj-repairs-p4 | claude4, then claude2 | Merged in #553 |
| 5 Fleet views, command help and usage sync | proj-repairs-p5 | claude4, claude3, then claude4 | Merged in #554 |
| 6 Remaining failing tests | proj-repairs-p6 | claude2 | Running since 16:32 UTC |
| 7 Documentation | proj-repairs-p7 | claude4, medium effort | Written and reviewed; publish the pages after the deploy |
| 8 MCP item references and failing tests | proj-repairs-p8 | claude3 | Merged in #549 |
| 9 Uncommitted API changes | proj-repairs-p9 | claude2 | Merged in #548 |
| 10 API and SDK tests outside delivery | proj-repairs-p10 | claude3 | Merged in #552 |

After the final merge: ask who owns the release, then deploy once, retire foxy-boxy, install the usage-sync script on both machines and rebuild the command line tool.

Usage sync install notes:

- Rebuild the command line tool with `AGENT_TOOLS_DTS=0`; the declaration step runs out of memory.
- Copy `cli/scripts/usage-sync-worker.mjs` to `/usr/local/bin/`. `usage-sync` clears the environment, so on hz-main change the script's default CLI path to `/root/wt/agent-tools-main/cli/dist/cli.js`.
- Apply the wrapper change from the phase 5 report to `/usr/local/bin/usage-readonly`. The program paths in that file differ between the machines, so edit it in place.
- `window-active` on hz-main falls back to `eight76 accounts list` when its accounts file is missing, so the new script does not need to write it.
- Run `usage-sync --now` and read `/var/log/usage-sync.log`.
