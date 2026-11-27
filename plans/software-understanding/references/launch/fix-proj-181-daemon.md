# PROJ-181 (daemon part) and leftover processes

Work only in `/root/wt/proj168` (branch `fix/proj-180-agy-end-tracking`; PROJ-180 is committed there). Read Issue PROJ-181 (`projects_read` resource `issue`, refs `["PROJ-181"]`, view `detail`) if you can; this note is enough if you cannot. The server part (point 1) is done in another repository. Do points 2 to 5 here, plus the leftover-process rule.

## Owner's rule
"876 projects should not be blocking work." 876 records work and never stops it.

## Do
1. **No stop on refusal.** Find every place in `cli/src/integration/` (hooks, notices, the context text they print) and `cli/src/daemon/` where an 876 refusal or outage could tell a worker to stop, wait, ask or repair, or could end it. Change the text so the worker keeps working and names the problem in its report. The daemon never kills a worker over an 876 refusal.
2. **Running but unobserved.** A managed worker whose observer registration was refused, but whose process is alive, is shown as running (unobserved), not `startup_failed`. `startup_failed` means the process never started or died during startup (`cli/src/daemon/classify.ts:126`).
3. **Log once.** A refused observer registration is logged once per worker with the reason, then retried quietly with backoff, not every 2 seconds (`cli/src/daemon/delegations.ts` around `observer registration failed`, and `daemon/taps/attach.ts`).
4. **No headless worker without write access.** `eight76 run` never starts a headless Claude or Codex worker in a mode where writes need approval. For a headless launch, pass the trusted flag (`TRUSTED_ACCESS_FLAGS`, `cli/src/daemon/run-command.ts:75`), or refuse the launch with the reason; pick whichever fits the existing access model and say why in the report. `eight76 profiles add` warns when a Claude or Codex profile has standard access.
5. **Leftover processes.** After PROJ-180, a worker whose leader exits normally while a descendant stays alive stays `running` forever. Rule: when the leader has exited and only descendants remain, wait a grace period (default 2 minutes, configurable), then stop the remaining tree with the existing stop path (`beginStop`: SIGTERM, then SIGKILL after `killGraceMs`). End the Execution with the leader's exit status, and note which processes were stopped and that they were left running. A worker must clean up after itself; the daemon only finishes the job.
6. Tests for each point, each failing first. Then run `cd cli && npx tsc --noEmit -p .`, `npx vitest run src/daemon src/end-reason.test.ts src/integration --maxWorkers=1`, and eslint on the changed files, through `eight76 heavy`, one at a time. Never delete, skip or loosen a test.

Do not restart, stop or rebuild the running daemon (`/root/.876/daemon`) or `/root/wt/agent-tools-main`, and do not stop the daemons under `/root/agy2-home` and `/root/agy3-home`: live workers depend on them. No commits, pushes or Git state changes. No MCP writes other than your own session and report. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/fix-proj-181-daemon-report.md`: each point, what you changed (file:line), the failing-first tests, and the commands with their real results.

End with the 876 report line from your prompt.
