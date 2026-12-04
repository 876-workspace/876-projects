# Lint fix in the agent session routes test

Corrective Brief (PROJ-302).

ESLint reports `@typescript-eslint/no-explicit-any` at `apps/api/src/modules/agent-sessions/agent-session.routes.test.ts` lines 344 and 354. Replace each `any` with the real type: the mock's parameter type or the service's input type. Don't use an eslint-disable comment.

Run only that test file, from `apps/api`: `../../node_modules/.bin/vitest run src/modules/agent-sessions/agent-session.routes.test.ts`. Don't commit. Add a line saying what you changed to `plans/projects-insights/reports/15a-final-polish.md`.
