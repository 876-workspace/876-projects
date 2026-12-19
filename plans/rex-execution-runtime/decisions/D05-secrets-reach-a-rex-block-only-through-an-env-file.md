# Secrets reach a Rex block only through an env file

## Context

`rex run --env` is documented as "saved with the terminal, not for secrets". Delegation tokens and account env must not appear in Rex sessions, events, inspect output, labels, restoration records or the process table.

## Decision

The daemon writes the environment with `saveQueuedEnv` (`engine.ts:1714`) and passes only the file path. The wrapper sources the file, deletes it, then execs the harness. No `--env` flags carry secrets. The block label is the executionId only.

## Consequences

Phase 1 proves no leak on the raw path; Phase 4 repeats it on the real path.
