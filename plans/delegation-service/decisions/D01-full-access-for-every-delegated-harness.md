# Full access for every delegated harness

## Context

Only Claude and Codex have a full-access flag (`TRUSTED_ACCESS_FLAGS` in `cli/src/harnesses/command.ts`).
Other harnesses launch in their standard mode and stop at the first permission prompt, since nobody is
attached to approve. Claude's auto mode refuses to run another harness with bypass flags when the
orchestrator builds the command itself; the owner approves full access for workers.

## Decision

Every harness in the launch catalog that has a full-access flag declares it in its catalog entry, and
eight76 always passes it for delegated (headless) launches. A harness with no such flag launches in its
standard mode with a warning in the `delegate` output.

## Rationale

The service builds the command, so the orchestrator never writes a bypass flag and auto mode has nothing to
refuse. One table keeps the flag next to the other launch facts for that harness.

## Alternatives considered

- Keep the flag in launch profiles: every profile must repeat it, and ad-hoc launches miss it.
- A per-person setting now: deferred to PROJ-289; full access stays the default.

## Consequences

Profiles no longer need `access: trusted`. The `--access` profile option stays for interactive runs.
