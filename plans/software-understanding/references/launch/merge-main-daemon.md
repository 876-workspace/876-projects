# Bring main's daemon fixes into the feature branch without losing its own daemon features

Repository `/root/projects/876-projects`, branch `feature/software-understanding`. Do not commit, push, stash, reset or switch branches.

## State
Merge commit `4592abb0` merged `origin/main` into this branch. For 12 conflicted files the orchestrator first took main's side, which dropped this branch's own daemon features (worker admission and headroom, `formatHeadroom`, `maxWorkers`, `workerScopes`, worktree delegation, `worked` in exit facts, `queuedReason`, `pendingQuestions`). Those 12 files are now restored, uncommitted, to this branch's version before the merge (`b9a8ed0b`):

cli/src/daemon/{classify,commands,commands.test,delegations,delegations.test,engine,engine.test,run-command,state,usage-ledger,usage-preflight}.ts and sdk/src/agent-daemon/format.ts

## Do
For each of the 12 files, apply main's changes since the merge base `38668ae460` onto this branch's version:
`git diff 38668ae460 origin/main -- <file>`. Keep both: this branch's features and every main fix. Main's fixes come from:
- #175 (PROJ-168, 169): readable worker names and todos; recorded quota never fails a launch
- #176 (PROJ-180, 181): a worker ends only when its processes have; 876 never stops a worker; one refused-registration log line with backoff; headless Claude and Codex always get write access
- #178 (PROJ-164, 165, 167): agent-session lifecycle for old clients, `eight76 run` creates a parent, `admitPending` re-loop, fast-exit bound in observer, routeRecording promise (record a route suspension once), per-engine active map, account resolution from HOME and `checkMissingAccountWarning`
- #179 (PROJ-169, 173, 159): **quota never refuses a launch**. Recorded quota only ranks candidates; a named profile always launches with a warning; only the harness's own quota error stops a worker; the `no-quota` refusal paths, verdict lines and `findNextHealthyProfile` are gone; `eight76 usage snapshot`; stale labels.
Where the two disagree on quota refusal, #179 wins. Where this branch's admission and headroom logic would refuse or queue a launch because of quota, make it rank or warn instead.

## Checks (7 GB host; nothing else runs now; `--maxWorkers=1`)
- `cd sdk && npx tsc --noEmit`, `cd cli && npx tsc --noEmit`, `cd mcp && npx tsc --noEmit`: 0 errors (`NODE_OPTIONS=--max-old-space-size=4096`). The mcp error at `src/delegate-tools.ts:100` (null into string) is yours to fix too.
- `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon` twice; `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/agent-daemon src/resources/agent-sessions.test.ts`; mcp `src/delegate-tools.test.ts`.
- `grep -rn "no-quota" cli/src mcp/src` shows no refusal path.

## Report
Per file: what came from main, what was kept from the branch, any conflict and how it was decided; checks as observed.
