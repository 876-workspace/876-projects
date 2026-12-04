# Fleet surfaces and theme tokens stay out of scope

## Context

Another orchestrator is working on fleet machines, accounts and quotas on branch `feat/delegation-service-defaults` (PROJ-281, PROJ-301). Owner: its design changes take precedence.

## Decision

No phase edits: `src/features/fleet/**`, `src/features/agents/**`, `src/features/delivery/**`, `src/app/api/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests}/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery}.ts`, `apps/api/prisma/**`. Metrics may read execution and run tables through their own repository in the statistics module.

## Consequences

Fleet and execution insights wait for that work (PROJ-314). New colours, if needed, use existing tokens.
