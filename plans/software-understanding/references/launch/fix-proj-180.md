# PROJ-180: an Execution ends only when its process has exited

Work only in `/root/wt/proj168` (branch `fix/proj-180-agy-end-tracking`, from origin/main). Read Issue PROJ-180 through `projects_read` (resource `issue`, refs `["PROJ-180"]`, view `detail`); it holds the observed case.

## The bug
Two agy workers launched by the daemon (`eight76 run agy2-neon-xhigh ...`) were marked `exited` / `exited-without-report` after about 5 minutes, with a synthetic final report, while their `agy.real` processes (children of the daemon) kept running and editing files for 10+ more minutes. agy1 and agy3 workers launched the same way were tracked correctly.

## Do
1. Find where the daemon decides an agy Execution has ended (start from `cli/src/end-reason.ts`, `cli/src/daemon/classify.ts` and the process supervision in `cli/src/daemon/`). Find the cause: which signal ended it early (a wrapper or launcher process exiting, a session-file or transcript watcher, a heartbeat timeout, the agy CLI forking `agy.real` into a new process group, or something else). Prove the cause with a test that reproduces it before you fix it.
2. Fix it so: an Execution is ended only when its process and its process group (every descendant it started) have exited, or after the daemon has stopped them; if the daemon sees an end while a descendant is still alive, it keeps tracking (or stops it, when the end came from a cancel), and never leaves it untracked.
3. Keep the fix small and in the existing owner; no second process-tree helper if one exists.
4. Tests: `cd cli && npx tsc --noEmit -p .` and `npx vitest run src/daemon src/end-reason.test.ts --maxWorkers=1` pass. Never delete, skip or loosen a test.

Do not restart, stop or rebuild the running daemon or `/root/wt/agent-tools-main`: three workers depend on it. No commits, pushes or Git state changes. No MCP writes. Use at most one heavy command at a time through `eight76 heavy`; the host has about 3 GB free and two other workers.

Report: `/root/projects/876-projects/plans/software-understanding/reports/fix-proj-180-report.md`: the cause with evidence (file:line), the failing-first test, the fix, and commands with their real results.

End with the 876 report line from your prompt.
