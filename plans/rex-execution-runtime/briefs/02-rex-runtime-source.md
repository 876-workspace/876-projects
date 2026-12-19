# Add rex as a runtime source in the SDK and API

Issue: PROJ-992
Repository: 876-projects, branch from `plan/rex-execution-runtime` (`feat/rex-runtime-source`). Do not commit; the orchestrator commits.
Decisions: D02, D03 (`plans/rex-execution-runtime/decisions/`).
Read `AGENTS.md`, `sdk/src/runtime/trust.ts` and its tests first.

## Objective

Rex runtime facts can be recorded and displayed, and can never satisfy verification or close work.

## Current code

- `sdk/src/runtime/envelope.ts:42`: `runtimeEventSourceSchema = z.enum(['otlp','hook','native-log','plugin','process','mcp','t3','derived'])`.
- `sdk/src/runtime/trust.ts:16`: `runtimeOnlyProvenanceSchema = z.enum(['otlp','hook','native-log','log','plugin','process','t3'])`; `semanticCapableProvenanceSchema = ['manual','mcp','derived','import']`.
- `sdk/src/types/agent-sessions.ts:176`: `AgentSessionRuntime.source: 'stream' | 'transcript' | 'hook' | 'process' | 't3' | 'none'`. `RUNTIME_AUTHORITIES = ['projects','external','observed']`.
- `sdk/src/resources/agent-sessions.ts:86`: provider handling for sessions.
- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts:201-202`: `provider === 't3' || provider === 't3-code'` decides T3-specific mapping; around line 220 the runtime source is chosen.
- `apps/api/src/modules/agent-sessions/agent-session.service.ts:948, 967`: provider checks.

## Target shape

1. Add `'rex'` to `runtimeEventSourceSchema` and `runtimeOnlyProvenanceSchema`. Do not add it to `semanticCapableProvenanceSchema`.
2. Add `'rex'` to `AgentSessionRuntime.source`.
3. Accept runtime binding provider `'rex'` wherever the API validates providers. Map it to source `'rex'` in the mapper. Rex sessions are not T3 sessions: do not add `'rex'` to the T3 checks.
4. No database migration unless the provider column is an enum; if it is, add the value in an additive migration under `apps/api/prisma/` and say so in the report.

## Tests

- `sdk/src/runtime/trust.test.ts` (or the existing trust test file): a `rex`-provenance fact cannot satisfy acceptance criteria, verification pass or fail, review approval, Task completion or Run completion.
- Mapper test: a binding with provider `rex` maps to runtime source `rex`, authority preserved.
- Run: `pnpm --filter @876/projects test <changed test files>` and `pnpm --filter @876/projects-api test <changed test files>`.

## Out of scope

Daemon changes, UI, anything that reads Rex.

## Report

Files changed, tests run with their output summary, and whether a migration was needed.
