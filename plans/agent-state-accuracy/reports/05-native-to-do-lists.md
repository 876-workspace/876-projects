# Native to-do lists of every agent

## Summary

Native task results now reach the owning session. Claude accounts get the hooks and native task setting. Live records expose `todo_state` for synced, missing and unsupported lists.

## Cause

`cli/src/daemon/taps/claude-transcript.ts:332` forwarded incremental tools before their result supplied the task ID. `cli/src/integration/hook-run.ts:2077` yielded to the tap and line 629 restricted reminders to launches. `cli/src/integration/setup.ts:105` detected a single home directory. `sdk/src/agent-types.ts:162` instructed workers to manually send a second list.

## Changes

Pair successful transcript results with their input and agent, merge updates under the state lock, and retain root task IDs across native resume. Enable Claude tools in the launch settings and each registry folder. Prefer TaskCreate and TaskUpdate in prompts. Rate-limit reminders after ten uses and fifteen minutes. Validate the API field in the SDK. Keep the 1,600-character limit by capping queue details at 100 characters.

## Changed files

- `apps/api/src/modules/agent-sessions/live-record.mapper.test.ts`
- `apps/api/src/modules/agent-sessions/live-record.mapper.ts`
- `cli/src/daemon/launch/worker-prompt.test.ts`
- `cli/src/daemon/launch/worker-prompt.ts`
- `cli/src/daemon/taps/claude-transcript.test.ts`
- `cli/src/daemon/taps/claude-transcript.ts`
- `cli/src/harnesses/command.test.ts`
- `cli/src/harnesses/command.ts`
- `cli/src/integration/commands.ts`
- `cli/src/integration/doctor.ts`
- `cli/src/integration/hook-config.ts`
- `cli/src/integration/hook-notices.test.ts`
- `cli/src/integration/hook-run.ts`
- `cli/src/integration/hook-todos.test.ts`
- `cli/src/integration/hook-todos.ts`
- `cli/src/integration/integration.test.ts`
- `cli/src/integration/setup.ts`
- `sdk/src/agent-session-state.ts`
- `sdk/src/agent-types.ts`
- `sdk/src/live-text.test.ts`
- `sdk/src/resources/live.test.ts`
- `sdk/src/resources/live.ts`
- `sdk/src/types/live-records.ts`

## Verification

The following checks were observed. Package checks used NODE_OPTIONS=--max-old-space-size=8192.

| Check | Result |
| --- | --- |
| `eight76 check --changed` | Stopped with exit 143 after nine minutes in API related tests under host memory pressure. |
| `pnpm --dir cli exec vitest run src/integration/hook-todos.test.ts src/integration/hook-notices.test.ts src/integration/integration.test.ts src/integration/hook-run.tap.test.ts src/daemon/launch/worker-prompt.test.ts src/daemon/taps/claude-transcript.test.ts src/harnesses/command.test.ts --maxWorkers=1` | 247 passed. Earlier runs exposed a hook-presence regression and host PID assumptions. The doctor check now validates task and notice hooks separately and the lifecycle tests isolate process discovery. |
| `pnpm --dir cli exec vitest run src/integration/integration.test.ts -t 'repairs all registered' --maxWorkers=1` | One passed, 92 skipped. |
| `pnpm --dir cli exec vitest run src/integration/integration.test.ts src/integration/hook-run.tap.test.ts --maxWorkers=1` | 101 passed on the final repeat. |
| `pnpm --dir sdk exec vitest run src/live-text.test.ts src/resources/live.test.ts --maxWorkers=1` | 14 passed. |
| `pnpm --dir apps/api generate` | Generated the missing local Prisma client after the first mapper run could not collect tests. |
| `pnpm --dir apps/api exec vitest run src/modules/agent-sessions/live-record.mapper.test.ts --maxWorkers=1` | The first run after generation found a 1,605-character record. After bounding queue detail all 18 passed twice. |
| `pnpm --dir cli typecheck` | Passed after narrowing unknown hook entries. |
| `pnpm --dir sdk typecheck` | Passed. |
| `pnpm --dir apps/api typecheck` | Passed after typing todo_state against the SDK enum. |
| `git diff --check` | Passed. |

## Deviations

Additional files cover the launch command, explicit setup selection, reminder state, SDK decoding, fixtures and regression tests. The direct worker prompt required the workspace check. The initial context call timed out. A narrower assignment call confirmed the Execution and Brief.

## Known limitations

No live fleet rollout or live harness launch was performed. The live record infers receipt from stored rows. An explicitly cleared list looks empty. The broad changed check remains incomplete.

## Follow-up actions

The orchestrator can review the uncommitted changes and repeat the workspace check when host pressure drops.
