# Discovery runs on the agent machine

## Context

Collectors in `mcp/src/docs-collectors.ts` already run on the agent's machine and post bounded, redacted snapshots through `docs.collect_reference`. The server stores snapshots with a fingerprint and the observed revision.

## Decision

All discovery adapters run where the code is checked out, against a named commit, using static analysis only (TypeScript compiler API, file parsing). The server never runs repository code. Discovery is triggered by `docs.init`, `docs.check` and Run finalize, not only by an orchestrator call.

## Consequences

Projects Community Edition needs no private provider to discover. Snapshot size bounds (`MAX_DOCS_SNAPSHOT_BYTES`) stay.
