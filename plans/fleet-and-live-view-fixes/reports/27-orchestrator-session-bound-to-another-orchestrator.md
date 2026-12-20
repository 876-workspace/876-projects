# Report: Orchestrator session bound to another orchestrator's Issue (PROJ-1110)

PR: https://github.com/876-workspace/876-projects/pull/530 (into `main`, branch `fix/proj-1110-orchestrator-session-bound-to`)

## Summary

A hook-started orchestrator session was moved onto other Issues whenever it delegated a Brief. `createParentOrchestratorExecution` (`cli/src/daemon/run-command.ts`) resumes the caller's session by native ref and sent the Brief's Run Issue as `issueKey`; the agent-session start then moves an existing root session to the Issue it names. A hooked caller is now started with the Brief's project only, so its session keeps its own claimed Issue or "no Issue". `--issue` still binds it. A caller without a native ref still gets its own parent session on the Brief's Issue.

## Changed files

- `cli/src/daemon/run-command.ts`: the Brief's Issue is sent only for a caller without a native ref.
- `cli/src/daemon/run-command.test.ts`: hooked caller starts without the Brief's Issue; `--issue` binds it.

## Checks

- `pnpm --filter @876/agent-runtime exec vitest run src/daemon/run-command.test.ts src/daemon/delegate-cli.test.ts`: run-command passes; delegate-cli has the same 40 failures as main.
- `pnpm --filter @876/agent-runtime typecheck`: 0 errors.
- `pnpm check:architecture`: passed.

## Deviations

- The fix is in the CLI, the owner of the call that named the wrong Issue. The server's move rule stays, because a session that names its own Issue should still move to it.

## Left undone

- No path binding a session to "the most recent claim on the machine" was found in code; not changed.
- Sessions already on a borrowed Issue are not moved back.
