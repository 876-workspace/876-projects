# Resume for Rex workers

## Summary

Implemented PROJ-1070. `eight76 resume` now differentiates process and Rex runtime bindings. Rex sessions launch the resumed harness command through `runInRex` as a new attempt of the same Execution using the existing restart/runtime-update flow, while process sessions continue to spawn the recorded resume command directly.

The shared launch path preserves the recorded cwd, child environment construction, delegation-token injection, attempt labels, earlier-attempt cleanup, and deadline metadata. OpenCode now has the verified `opencode run --session <id>` resume form. Rex launch failures emit a JSON error with the typed rejection reason when supplied by `DelegationRejectedError`, and otherwise report `invalid-config`.

## Changed Files

- `cli/src/daemon/resume-command.ts`
- `cli/src/daemon/resume-launch.ts` (new)
- `cli/src/daemon/attempt-launch.ts` (new)
- `cli/src/daemon/resume.ts`
- `cli/src/daemon/restart-command.ts`
- `cli/src/daemon/restart-command.test.ts`
- `cli/src/daemon/session-artifacts.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter ./cli exec vitest run src/daemon/restart-command.test.ts src/daemon/session-artifacts.test.ts src/runtimes/rex-runner.test.ts` | Passed: 3 test files, 44 tests. |
| `pnpm --filter ./cli typecheck` | Passed: `tsc --noEmit` exited 0. |
| `pnpm check:architecture` | Passed: `API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed.` |
| `git diff --check` | Passed with no output. |

The tests cover Claude Code, Codex, and OpenCode Rex resume command construction, API-allocated attempt numbers, new-attempt runtime updates, env and deadline preservation, Rex unavailability as `invalid-config`, and unchanged process resume behavior.

## Deviations

No `launch/reject-reasons.ts` module exists on this branch, so Rex failures use the existing `DelegationRejectedError` reason when present and fall back to `invalid-config` as the Brief specifies.

The existing command-channel test in `session-artifacts.test.ts` was clock-adjusted because capabilities are intentionally cached for 60 seconds; production caching behavior was not changed.

No commit was created.
