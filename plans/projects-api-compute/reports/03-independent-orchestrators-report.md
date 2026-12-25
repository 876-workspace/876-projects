# Independent orchestrators in the live view

## Summary

An orchestrator can now be launched, or moved, to the top level. It has no parent, the session that launched it is recorded as "Launched by", and it shows as a root in the live view, the fleet board, `eight76 children` and the claims. Nested orchestrators are marked. Nothing is committed or deployed, and nothing was tried against a live API.

One limit on requirement 6: an independent session keeps its **own** Run safe only when that Run differs from the launcher's. See "What is left".

## How it works now

- `eight76 delegate`, `eight76 run`, `eight76 recipe` and MCP `delegate.start` take `--independent` (`independent: true`).
- `eight76 reparent <id> --independent` moves a session and its workers to the top level (`parentId: null`). Its open claims follow. It stays on its Run.
- `--role orchestrator` without `--parent` or `--independent` nests as before and says so.
- A new column `projects_executions.launched_by_execution_id` (migration `20261223010000_execution_launched_by`) holds the launcher. It is information only: no foreign key, no lineage.
- Ending the launcher leaves the independent session open. Retrying a failed independent orchestrator through the API keeps it independent.

## Decisions taken

1. A migration was needed: no existing field records a launcher without making it a parent.
2. `--independent` implies the orchestrator role. Any other role is refused.
3. It needs `--brief` or `--issue`, so the launch has its own work and never falls back onto the launcher's Run. A Brief with no Run and no Issue is refused.
4. A delegated worker token cannot launch or move to independent, only the person's own credentials. This matches `reparent`. **An orchestrator that was itself launched with a token therefore cannot use `--independent`.**
5. It still counts against the launcher's concurrent worker limit and takes a slot on the machine's board.
6. Its worker token names no creating session, so the refresh route accepts an omitted `parentExecutionId` for such tokens.
7. It works with no calling session at all; then nothing is recorded as launcher and no session is started for it.
8. `eight76 recipe` accepts the option too, because `delegate` runs through the same code.

## Changed files

- API: Prisma schema and migration; `agent-sessions`, `delivery` (delegation, repository, schemas, retry, token refresh), `execution-requests`, `issue-claims`.
- CLI: `cli.ts`, `daemon/independent.ts` (new), `run-command.ts`, `reparent-command.ts`, `delegations.ts`, `launch-recipe.ts`, `engine.ts`, `fleet-command.ts`, `launch/token.ts`, `credential-refresh.ts`, `projects.ts`.
- MCP: `delegate-tools.ts`.
- SDK: delegation, execution, session, claim and board contracts; `agent-daemon/format.ts`.
- Web: `features/agents/presence` (adapter, types, scope card, agent row), using existing text and pill styles.

Phase 2 also works on `cli` and `mcp`; expect to merge `engine.ts`, `delegations.ts`, `cli.ts` and `delegate-tools.ts` by hand if it touched them.

## Verification

Tests ran with the worker's own `PROJECTS_*` and Claude session variables unset. "Same as base" means the same failing test names on a copy of commit `a06c10159`.

| Command | Exit | Result |
| --- | --- | --- |
| `pnpm build` in `sdk`, `cli` | 0, 0 | observed |
| `npx tsc --noEmit` in `sdk`, `apps/api`, `cli`, `mcp`, root | 0 each | observed |
| `npx vitest run` in `mcp` | 0 | 1266 passed |
| `npx vitest run` in `sdk` | 1 | 3003 passed, 2 failed, same as base (glossary and product catalogue) |
| `npx vitest run` in `cli` | 1 | 2502 passed, 81 failed, all of them failing on base; none new |
| `npx vitest run --config vitest.config.ts` in `apps/api` | 1 | 7669 passed, 86 failed, same as base; 597 skipped |
| `pnpm exec vitest run --config vitest.config.ts` at root | 1 | 6663 passed, 18 failed (19 names), all failing on base |
| `node scripts/check-database-schema.mjs` | 0 | observed |
| All migrations applied to a temporary local Postgres 18 database, then dropped | 0 | column and index present |
| `eslint` on changed files | 0 | warnings only |
| Database integration tests (`test:delivery-db`) | | not run: the new queries are covered only by mocks |
| Live launch against a running API, and a browser check of the live view | | not run |

The web run came before the last CLI and API edits; no web source changed after it.

## Docs

`docs.check` was refused for this worker ("project is outside the authorized scope"), with and without a project. No docs were written. The agent delegation and live view pages need the new option.

## 876 problems

- The delegation credential expired before the end of the work. `execution.report` and `projects_describe` were refused ("The delegation credential is no longer valid"), so **876 has no Execution Report for this attempt**; this file is the report.
- Earlier, `projects_context` could not read the project or Run for this worker.

## Agent-facing text to review

Marked `TODO(guidance)` in the code; the Brief gave no wording:

- the nested orchestrator notice and the `--independent` refusals (`cli/src/daemon/independent.ts`)
- "… now runs at the top level." (`reparent-command.ts`)
- the `independent` parameter description on `delegate.start`
- four API refusals (`delivery.schemas.ts`, `delivery.managed-delegation-service.ts`)

## What is left

- **Shared Run.** A moved session keeps its Run, and a launch whose Brief or Issue sits on the launcher's Run shares it. Cancelling children at finalization does not reach it, but an interrupted finalization of that shared Run still ends it. Giving it a Run of its own would change Run membership, which the Brief did not ask for. Decide whether that is wanted.
- **Order of release.** The API and its migration must ship before a CLI that sends `independent`.
- **Retry button.** The live view offers Retry on worker rows only, not on a failed independent root.
- **`delegate --dry-run`** is the only remaining caller of `commandDelegateInner`; its launch half is unused code that predates this work, as do the delegate CLI tests that fail on base.
- **Test environment.** Running the suites inside a delegated worker leaks `PROJECTS_*` variables into tests.
- **PROJ-1080** (orchestrators that never appear): not investigated. One related fact: the session list only reads Runs where at least one execution has a session title.
- The reported nesting (`agex_01a2a4175c9573e4970686b57ad6b26b`) is today's intended default. `eight76 reparent <id> --independent` moves it once this ships.
