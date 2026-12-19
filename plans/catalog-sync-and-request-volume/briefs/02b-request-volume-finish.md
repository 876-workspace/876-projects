# Request volume finish and CLI regressions

Corrective phase for PROJ-987 (request volume), with CLI regressions from this branch. Work in `/root/projects/876-projects` on powerhouse (branch `fix/catalog-sync-and-request-volume`, uncommitted work from Phases 1–5 present: keep it). Do not commit. Touch `cli/`, `sdk/` and `src/` only as needed below.

## 1. CLI regressions (fix first)

`cd cli && npx vitest run` fails 3 files that pass on main (`/root/rel-projects-main` is a clean main clone to compare against):

- `src/daemon/delegations.test.ts` › "passes trusted write-access flags for headless Claude and Codex installs even with standard acc…": the Claude argv no longer includes `--dangerously-skip-permissions`. Find which branch change in `cli/src/daemon/` (model-catalog launch resolution from PROJ-989 is the likely cause: `cli/src/model-catalog.ts`, `run-command.ts`, delegate argv building) dropped the trusted write-access flags, and restore them.
- `src/daemon/offline-launch.test.ts` › "does not launch either command when the reachable API rejects the parent": with a reachable API that rejects the parent, the first message is now "Could not verify parent … network/offline". A branch change (likely PROJ-990 `cli/src/daemon/retry-after.ts` or the catalog lookup) turns an API rejection into an offline error. Make an API 4xx stay an API error; only real network failures read as offline.
- `src/daemon/taps/attach.test.ts` › "starts Claude tailing at EOF…": "Timed out waiting for transcript attacher I/O". Run it alone 3 times; if it passes alone, report it as load-flaky and leave it. If it fails alone, find the branch change responsible and fix it.

## 2. Request volume: finish and measure

Read `briefs/02-request-volume.md`. Most items are in the tree. For each of its targets, state done/not done with file:line. Implement what is missing, limited to: hook event coalescing, session read caching/backoff in the daemon, poll intervals for queued work (no polling under 15 s when idle), and the batched price lookup in the AI catalog page. Then produce the before/after table the Brief asks for: requests per minute per route for one idle daemon with one worker, measured by counting calls in the existing SDK request layer under the CLI tests or a short local script against a mocked server. No live API calls.

## Checks

`cd cli && npx vitest run` (target: same failures as main, 16 files there), `cd sdk && npx vitest run`, `npx tsc --noEmit -p cli` and `-p sdk` (report counts vs main). Report exact numbers.

## Report

Final report: each regression's cause and fix, the PROJ-987 done/not-done list, the request table, and check output.
