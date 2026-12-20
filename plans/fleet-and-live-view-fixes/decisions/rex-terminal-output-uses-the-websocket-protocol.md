# Rex terminal output uses Rex's control and data WebSocket protocol

Issue: PROJ-1108. Related: D11 in `plans/rex-execution-runtime/decisions/` (supported Rex versions are pinned).

## Context

The forwarder needs a block's terminal bytes for the observer tap. `RexClient` uses these Rex CLI commands: `version`, `whoami`, `list`, `new`, `block list`, `block call … process`, `block close` and `events --all --json`. None of them returns terminal output. The PR #498 report found that `rex events --all --json` carries block lifecycle and status events, not output bytes. No Rex binary or Rex documentation is in this repository, so the CLI help and the server API docs could not be read from here.

## Decision

Rex's control WebSocket (`/api/control`, `rex.control.v1`) and terminal data WebSocket (`/api/data`, `rex.data.terminal.v1`) are the supported path for terminal output. `RexClient.terminalOutput()` keeps that implementation.

The protocol is pinned with the rest of the client (D11): `cli/src/runtimes/rex-config.ts` holds `REX_API_REVISION = 31` and `supportedRex` accepts Rex 1.0.x with that revision only. `terminalOutput()` refuses any other server before opening a connection, and its hello sends the pinned revision, not whatever the server reports. The runner, the forwarder and the stream share one unsupported-version message.

## Revisit when

A Rex release adds an output subcommand or output bytes to the event stream, or the supported revision moves past 31. Either one replaces the WebSocket code instead of adding a second path.
