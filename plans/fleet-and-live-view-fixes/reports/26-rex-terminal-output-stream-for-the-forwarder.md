# Report: Rex terminal output stream for the forwarder (PROJ-1108)

PR: https://github.com/876-workspace/876-projects/pull/529 (into `feat/rex-report-output-usage`, branch `fix/proj-1108-rex-terminal-output-stream-for`)

## Summary

No supported replacement was found: the Rex CLI commands `RexClient` uses (`version`, `whoami`, `list`, `new`, `block list`, `block call … process`, `block close`, `events --all --json`) return no terminal bytes, and the event stream carries lifecycle and status events only. The control and data WebSocket protocol therefore stays as the supported path. The Decision is in `decisions/rex-terminal-output-uses-the-websocket-protocol.md` on this branch. The code change pins the protocol to Rex 1.0.x with API revision 31 (D11): `terminalOutput()` refuses other servers before connecting and sends the pinned revision, and one unsupported-version message is shared by the runner, the forwarder and the stream.

## Changed files

- `cli/src/runtimes/rex-config.ts`: `REX_API_REVISION`, `unsupportedRexMessage`, decision note.
- `cli/src/runtimes/rex-client.ts`: version guard and pinned hello revision in `terminalOutput()`.
- `cli/src/runtimes/rex-forwarder.ts`, `cli/src/runtimes/rex-runner.ts`: the shared message.
- `cli/src/runtimes/rex-client.test.ts`: unsupported server refused before any connection.
- `cli/src/runtimes/rex-runner.test.ts`: new message.

## Checks

- `pnpm --filter @876/agent-runtime exec vitest run src/runtimes src/daemon/rex-recipe-launcher.test.ts`: 58 passed.
- `pnpm --filter @876/agent-runtime typecheck`: 0 errors.
- `pnpm check:architecture`: passed.

## Deviations

- The Decision lives on this plan branch, because the D11 file sits on `plan/rex-execution-runtime`, which this plan does not edit.

## Left undone

- Reading `rex --help`, the `rex block` subcommands and the Rex server API docs directly: no Rex binary or docs are available from git here.
