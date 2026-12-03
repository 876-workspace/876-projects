# A launch without a calling session starts one for the caller

## Context

`commandDelegateInner` (`cli/src/cli.ts`) fails with `No calling execution found` when it cannot resolve a
parent, and a wrong or ended `--parent` fails later. Nothing is launched.

## Decision

Resolution order: a valid `--parent`; the environment and native session chain
(`resolveCallingExecutionId` in `cli/src/daemon/commands.ts`, then the native session binding); else
delegate starts an orchestrator session for the caller on the Brief's Issue (or `--issue`) and uses it as
the parent. A `--parent` that does not exist or has ended is dropped with a warning and the rest of the
order applies. The launch is refused only when the Projects API is reachable and refuses the credential.

## Rationale

The parent link is tracking. Starting a session gives the worker a real parent in the live view instead of
refusing the launch.

## Alternatives considered

- Launch as a root execution with no parent: the worker would have no orchestrator in the live view.

## Consequences

`delegate` output names the parent it used and why.
