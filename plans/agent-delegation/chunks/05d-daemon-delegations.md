# Chunk 05d — Daemon delegation start, route suspension, fallback

Parent brief: `briefs/05-managed-delegation-and-routing.md` — implement **§E and the route-suspension/one-fallback part of §D**.
Depends on: 05c.

Files you own: `cli/src/daemon/delegations.ts` (+ tests), wiring in `cli/src/daemon/*`, nothing in the API except calls through the SDK.
Not in this chunk: MCP tools, CLI `delegate` command.

Done when:

- `startDelegation({ executionId })` resolves the profile, runs preflight (failure → runtime-update `startup_failed`), issues the delegation token (renewed while the process lives), keeps OTLP telemetry for harnesses that support it (warnings only), builds the command with `buildDelegatedHarnessCommand`, prepends the worker preamble from `guidance/runtime-text.md` §2 verbatim, and launches through the Phase 04 daemon `launch`.
- A usage-limit or auth exit posts route health `suspended` with the parsed reset; a delegation without an explicit target gets exactly one automatic fallback attempt on the same Brief (never more, never for other failures).
- Integration test with a fake harness script and a mocked API: quota output → route suspended → one fallback launched.

Tests to run: the new daemon tests and the existing daemon suite; CLI typecheck once.
Report: `reports/05d-daemon-delegations-report.md`
