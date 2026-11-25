# PROJ-165: daemon delegation tests pass reliably under load

Edit only cli/src/daemon/** (not local-tools-refresh*) and sdk/src/agent-daemon/**. Another worker owns everything else in the tree; do not touch, format or revert it. No commits, no Git state changes, no deploys, no live daemon, no `.env`.
Problem: `cli/src/daemon/delegations.test.ts` failed 3 of 33 on hz-main while another worker ran, then passed 33 of 33. One failing test: "retries startup on the same execution without a terminal notice or consuming the fallback". Find the race (fixed sleeps, timeouts used as synchronization, shared ports or temp dirs, unawaited promises) and fix the test or the code; if the code is wrong, fix the code. Do not raise timeouts as the fix and do not skip tests.
Proof: run `pnpm --filter <cli package> exec vitest run src/daemon/delegations.test.ts` 10 times in a row, at least 5 of them while `yes > /dev/null` runs on 2 cores (kill it after), then the whole `src/daemon` folder once. All pass.
Report: plans/software-understanding/reports/fix-proj-165-report.md with the cause, files, and every command with exit codes.
