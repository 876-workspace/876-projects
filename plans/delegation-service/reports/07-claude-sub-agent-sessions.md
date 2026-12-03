# Claude sub-agent sessions

## Summary

Partial implementation. Claude sub-agent session calls are routed to the hook-created execution, and their launch descriptions and plan guidance are surfaced. The expanded live plan panel and the Brief-title fallback still need work; the checkout scope excludes the panel and provides no trusted Brief title in the hook payload.

## Changes

The synchronous Claude PreToolUse hook rewrites a sub-agent `projects_session start` as an update to its bound execution, carrying title, stage and tasks. Subsequent updates and ends are also targeted to the child. This uses Claude's `updatedInput` rather than server-side adoption because the hook already has the agent ID and execution binding. Claude Code 2.1.330's installed binary contains both `updatedInput` and `SubagentStart` `additionalContext` support. The hook passes plan instructions at sub-agent start, uses the description as the Claude title and retains the agent type as identity role. Non-Claude title behavior is retained. Agent tool result title correction is suppressed for Claude so a later self-reported title is not overwritten.

## Verification

| Check | Result |
| --- | --- |
| `pnpm --dir cli exec vitest run src/integration` | Final run: 186 passed, 3 failed. The failures were the out-of-scope hook template mismatch, environment-dependent doctor checks, and an inherited Codex PID in a lifecycle test. |
| `pnpm --dir cli typecheck` | First attempt did not run: host capacity guard returned exit 75 after 90 seconds. Retry started `tsc --noEmit` but exited 134 after exhausting its 1 GB Node heap. |
| `git diff --check` | Passed. |
| `projects_workflow docs.check` | Ran with project ID; reports open CLI integration and overview documentation requirements. The context docs source binding was invalid. |

## Remaining work

- Synchronize `mcp/templates/hooks/claude-code/settings.example.json` with the generated matcher; the Brief restricts changes to `cli/src/integration/` and the MCP session tool. The template synchronization test currently fails.
- The expanded agent plan panel in `src/features/agents/fleet/agent-trail.tsx` still renders “No plan tasks reported” with no tasks. Its parent passes only tasks; surface current activity there. These files are outside the permitted scope.
- Support the Brief-title prompt fallback using an authoritative Brief title; arbitrary prompt text must remain private. Current fallback is `<agent type> sub-agent`.
- Confirm typecheck and integration suite on an available host. Existing tests also showed environment-dependent doctor checks and an unexpected inherited Codex PID.
