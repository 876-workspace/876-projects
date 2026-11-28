# PROJ-173: orchestrators see every account's current usage at each check-in

Work only in `/root/wt/agent-tools-main` (branch `fix/proj-173-usage-snapshot`, created for you on top of the PROJ-169 fix). Read Issue PROJ-173 (`projects_read` resource `issue`, ref `PROJ-173`): its description is the specification. Read the repository's `AGENTS.md`.

The orchestrator already proved every reader works with zero tokens. `/root/projects/876-projects/plans/software-understanding/references/launch/usage-feed-reference.sh` is the working shell version: agy `/usage` per HOME, `claude -p /usage` per config directory, and Codex `app-server` JSON-RPC `account/rateLimits/read`. Build the real thing in the daemon and CLI; do not ship the shell script.

## Do (PROJ-173 Wanted 1 to 6)
1. Reuse the readers in `cli/src/daemon/usage-readers.ts` and `usage-probe.ts` (`readHarnessUsage`), and add the Codex app-server reader there; the rollout reader becomes its fallback. Search for the owner of each behaviour before you add one.
2. `eight76 usage snapshot [--all-machines] [--json]`: one line per account and bucket, with a per-account timeout. `--all-machines` reads the other fleet machines through the existing SSH lane configuration; find where the fleet commands already define it.
3. The daemon runs the snapshot every 5 minutes and records it in the ledger, together with the previous reading. Readings recorded this way are `provenance: reported` and supersede older rows (the PROJ-169 rule).
4. `eight76 usage changes --since <time>`: only moves of 3 points or more, and crossings of 20%, 5% and 0%. Add one line to `/root/bin/worker-watch` output that calls it. That script is outside the repository; edit it in place and say so in the report.
5. Stale labels (older than 15 minutes) wherever a reading is printed. The `projects_context` and delegation-result parts of PROJ-173 (Wanted 4) need API changes in 876-projects: list them in the report as follow-up, and do not build them here.
6. No probe by default. Keep the existing probe only as the last resort for a harness without a free reader, with the cheapest model.

Tests for each reader's parser (use captured outputs; no live calls in tests), the change filter and the stale label. One opt-in live test behind an environment flag, as the existing ones are.

Make no commits, pushes or Git state changes, and no MCP writes. One heavy command at a time through `eight76 heavy`; the host has 7 GB and two other workers. Check with `cd cli && npx tsc --noEmit -p .` and `npx vitest run src/daemon --maxWorkers=1`, then `pnpm agent-tools:build`. Never delete, skip or loosen a test.

Report: `/root/projects/876-projects/plans/software-understanding/reports/fix-proj-173-report.md`: what you built, a real `eight76 usage snapshot` output from hz-main, what is left as follow-up, and every check with its real result.

End with the 876 report line from your prompt.
