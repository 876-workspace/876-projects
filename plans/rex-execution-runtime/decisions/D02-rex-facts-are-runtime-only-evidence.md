# Rex facts as runtime-only evidence

## Context

`sdk/src/runtime/trust.ts` lists runtime-only provenance (`otlp`, `hook`, `native-log`, `log`, `plugin`, `process`, `t3`) that may support display state, activity, health, timing and coverage but never acceptance criteria, verification, review approval, Task completion or Run completion.

## Decision

`rex` joins `runtimeOnlyProvenanceSchema` and `runtimeEventSourceSchema`. A Rex exit event may set `Entry.exit` and end the process record. It never writes Execution, Run, Task or Issue completion. Program status from Rex (OSC 7501) is activity only and never counts as a heartbeat.

## Consequences

Phase 2 adds a test that asserts it. The report-file handoff and Run completion stay the only ways work closes.
