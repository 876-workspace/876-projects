# Rex as a runtime adapter inside the daemon

## Context

Two earlier proposals suggested replacing the daemon with Rex plus a thin connector. The daemon owns admission and queueing (`Engine.previewAdmission`, `admitQueued`), usage and quota preflight, account installs, worktrees, delegation tokens, report-file handoff, exit classification, the outbox and the journal. Rex covers spawning, supervision and observation. The failures we see (false `startup_failed`, dropped exits, memory kills) sit at the edge between spawning and the daemon, not in coordination.

## Decision

Rex is a second external runtime adapter in `cli/src/daemon/runtimes/`, beside T3. A launch route may declare `runtime: 'rex'`. Everything before the spawn and after the exit stays in the daemon. No shared `ExecutionProvider` interface is extracted in this Goal; it is extracted after two real adapters exist.

## Consequences

- No queue, admission or finalization code is duplicated.
- The process runtime stays the default everywhere until Phase 6 proves Rex.

## Alternatives considered

- Replace the daemon: rebuilds the parts that already work and loses memory admission.
- Interface first: designs an abstraction from one adapter's needs.
