# Todo progress of workers

## Summary

All four requirements are in place. A launched Claude Code worker is told to send its todos with `projects_session` and is reminded when the list is 15 minutes old. A Codex plan whose items have no status shows its first open item as current. The changed test files and both typechecks pass. Nothing is committed, and no real worker was launched to try it.

## Changes

- `SHARED_AGENT_LINES.todoWithSession` holds the Claude Code line, word for word. The launch prompt picks the line by coding tool, and Claude Code without the 876 tools gets none.
- `SessionState.todoList` is the clock. `hook-todos.ts` decides what one tool use does to it.
- The notice hook returns the reminder before the notices of children, in one context block.
- `mapTodoItems` marks the first open item `in_progress` when no item has a status.
- Changeset: `.changeset/worker-todo-progress.md`, patch for `@876/projects` and `@876/agent-runtime`.

## Changed files

- `sdk/src/agent-types.ts`, `sdk/src/agent-session-state.ts`
- `cli/src/daemon/launch/worker-prompt.ts`, `cli/src/native-worker-command.ts`, `cli/src/daemon/run-command.ts`
- `cli/src/integration/hook-run.ts`, `hook-normalize.ts`, `hook-todos.ts` (new)
- `cli/src/daemon/taps/codex-stream.ts`
- `cli/src/integration/hook-todos.test.ts` (new), `hook-notices.test.ts`, `cli/src/daemon/launch/worker-prompt.test.ts`, `cli/src/daemon/taps/codex-stream.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `vitest run` in `cli` for the four changed test files | Passed: 4 files, 53 tests |
| `vitest run` in `sdk` | Not run: no `sdk` test file changed |
| `pnpm --filter @876/projects typecheck` | Passed with `NODE_OPTIONS=--max-old-space-size=4096`; out of memory at the default heap |
| `pnpm --filter @876/agent-runtime typecheck` | Passed, same setting |
| `eslint` on the changed files | Passed; the CLI run prints a notice that no Next.js pages directory exists |
| Other test files that use the changed code | Not run: the worker setup allows only the changed test files |
| A launched Claude worker or a live Codex run | Not run: workers launch no agents |

Before the merge, run `integration.test.ts`, `hook-run.tap.test.ts`, `delegations.test.ts`, `run-command.test.ts`, `native-worker-command.test.ts` and `end-class.test.ts`.

## Deviations

- `run-command.ts` did not pass `harness` either, so it does now, along with `native-worker-command.ts`. The other callers already passed it.
- `noticeContext` now has four callers, not three. It takes an optional `lead` text instead of returning the block, so the three callers without a reminder did not change.
- `updateState` always writes. The reminder uses the same session lock with `readState` and `writeState`, so it writes only when the clock changes. A tool use that changes nothing takes no lock.
- Prettier also reformats older lines in four of the changed files. Those hunks were left out.

## Known limitations

- A Claude worker whose route has no 876 tools gets no todo line, but the hook can still remind it to call `projects_session`. The hook cannot tell which routes have the tools.
- The 876 tools of this worker were bound to the orchestrator's session `agex_01a2b269f3317353a3f33197e2a5770e`, not to its own `agex_01a2b2703d49725e99d5195daa366481`. An update for its own session was refused (`auth/forbidden-capability`), so it sent no todos and did not end a session. One earlier update without any field resolved to the orchestrator's session.

## Follow-up actions

- Run the test files listed under Verification.
- End or check the worker session `agex_01a2b2703d49725e99d5195daa366481`.
