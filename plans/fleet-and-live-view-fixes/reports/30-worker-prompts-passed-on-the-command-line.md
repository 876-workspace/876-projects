# Worker prompts passed on the command line

## Summary

Claude, Codex, agy and OpenCode delegated launches carry the prompt through stdin. The change covers daemon, Rex, fresh attempt, launch recipe, offline headless and native fallback launches.

## How it works now

The command launcher writes a uniquely named 0600 file in the existing private runtime directory. The POSIX wrapper opens and unlinks the file before exec. The Windows wrapper supplies the private file as the child's stdin and closes and removes it when the child exits. Codex MCP env forwarding and harness flags are retained.

## Changed files

- `cli/src/harnesses/worker-prompt-input.ts` — private prompt transport.
- `cli/src/harnesses/worker-prompt-input.test.ts` — four spawned fake workers receive a 256 KiB Unicode prompt over stdin, assert that argv lacks prompt text, verify mode 0600 and deletion after launch.
- `cli/src/daemon/delegations.ts`, `cli/src/daemon/launch-recipe.ts`, `cli/src/daemon/offline-launch.ts`, `cli/src/daemon/resume-launch.ts`, `cli/src/native-worker-command.ts` — apply the transport before handing the generated worker command to the launcher.
- `cli/src/daemon/delegations.test.ts`, `cli/src/daemon/offline-launch.test.ts`, `cli/src/daemon/launch-recipe-builder.test.ts`, `cli/src/native-worker-command.test.ts` — verify private prompt delivery at the launch boundaries. The offline delegation tests now call the exported delegation function because the current public CLI delegate route uses launch recipes and rejects their standard-access fixture before any worker starts. The offline fallback and replay assertions remain in place.

## Acceptance criteria

- [x] Claude, Codex, agy and OpenCode workers receive the prompt through stdin.
- [x] Tests assert that spawned argv contains no prompt text.

## Verification

| Check | Result |
| --- | --- |
| `git show origin/plan/fleet-and-live-view-fixes:plans/fleet-and-live-view-fixes/briefs/30-worker-prompts-passed-on-the-command-line.md` | Passed. Brief read, observed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/harnesses/worker-prompt-input.test.ts src/daemon/delegations.test.ts src/daemon/offline-launch.test.ts src/daemon/launch-recipe.test.ts` | Initial run, 99 passed and 5 failed, all in offline tests that entered the recipe guard. Observed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/offline-launch.test.ts --maxWorkers 1` | Reproduced 5 failures, then passed all 19 after directing the offline delegation fixture to the exported delegation function. Observed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/harnesses/worker-prompt-input.test.ts src/harnesses/command.test.ts src/native-worker-command.test.ts src/daemon/launch-recipe-builder.test.ts src/daemon/launch-recipe.test.ts --maxWorkers 2` | Passed 158 tests across 5 files. Observed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/offline-launch.test.ts -t 'keeps offline headless Codex' --maxWorkers 1` | Passed 1 targeted test, 18 skipped by filter. Observed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/native-worker-command.test.ts src/harnesses/worker-prompt-input.test.ts src/daemon/launch-recipe-builder.test.ts --maxWorkers 2` | Passed 22 tests across 3 files. Observed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/harnesses/worker-prompt-input.test.ts src/harnesses/command.test.ts src/daemon/delegations.test.ts src/daemon/launch-recipe-builder.test.ts src/daemon/launch-recipe.test.ts src/daemon/offline-launch.test.ts src/native-worker-command.test.ts --maxWorkers 2` | Passed all 236 tests across 7 files. Observed. |
| `pnpm --filter @876/agent-runtime typecheck` | Passed, including the final recheck. Observed. |
| `pnpm check:architecture` | Passed. Observed. |
| `git diff --check` | Passed. Observed. |
| `docs.check` | First denied the project key, then succeeded with the delegated project ID. It reported an informational module page and an overview contract for the existing runtime package. Observed. |
| Real provider turns and Windows execution | Not run. The Brief prohibits launching other agents. Windows is unavailable on the current host. |

## Known limitations

The fake-worker tests verify the transport and exact received prompt bytes on POSIX. Files for abandoned launches are eligible for the existing private runtime-file age sweep. The live CLI help was inspected for agy and OpenCode, but vendor behavior in a real provider turn remains unverified. The documentation requirements are left to the orchestrator because the Brief prohibits editing Projects records. The package already exists and the prompt transport changes its internal implementation.

The delegated context returned the execution and assignment but withheld the project and run detail operations. There was no native todo tool exposed in this worker session.

## Follow-up actions

The orchestrator can resolve the documentation requirements and verify provider-specific execution and Windows on suitable hosts.
