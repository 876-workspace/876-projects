# Local tool and usage checks

## Objective

`eight76 doctor` checks the tools that are in use, and an account without reported limits is shown as that instead of as an error.

## Scope

- `cli/src/api-version.ts`, `cli/src/local-tools-paths.ts`, `cli/src/integration/doctor.ts`, `mcp/src/doctor.ts`
- `cli/src/daemon/usage-collector.ts`, `usage-readers.ts`, `quota-parsers.ts`, `usage-reader-state.ts`, `usage-snapshot.ts`
- `sdk/src/` types of usage readings, `src/features/usage/`
- `sdk/src/ai-catalog/seed/harness-models.ts` and the bundled model data
- `apps/api/src/scripts/sync-ai-catalog.ts`
- The tests beside these files

Read `../plan.md` first.

## Requirements

### 1. The checkout that doctor reads

`resolveMcpDir` in `cli/src/api-version.ts` ends with `~/projects/876-projects`, which may be on any branch. The build in use can be in another checkout, so doctor reports an outdated build after a rebuild.

- Look first at the MCP server that the tools really start: the command registered in the tool's own configuration, followed through links to its package folder.
- Then the checkout that `local-tools-paths.ts` names, then the folder that the running `eight76` belongs to. The environment variables keep their place at the front.
- `~/projects/876-projects` is used only when nothing else is found, and the output then says so.
- Doctor prints the folder and the revision that it compared. When several tools use different builds, it lists each.
- Compare with `origin/main` of the checkout that is in use. Without a network, say that the comparison is as old as the last fetch.

### 2. A usage report without limits

`claude -p /usage --output-format json` can succeed with no `Current session` and no `Current week` line for a signed-in account. The reader calls that `no rows parsed`, retries every 15 minutes, and keeps figures from a week that has ended.

| Reader result | State | Shown | Next read |
| --- | --- | --- | --- |
| Limits found | As today | As today | As today |
| Exit code 0, a recognised usage report, no limit lines | `not-reported` | "No limits reported by Claude" and the time | Every 60 minutes |
| Exit code 0, text that is not recognised | Failed, as today | As today | As today |
| Other failures | As today | As today | As today |

- Recognise the report by its fixed parts. Use the fixture `cli/src/daemon/__fixtures__/usage/claude.txt`, without its limit lines, for the test. Do not guess other wording.
- `not-reported` clears a stored window whose reset time has passed. A window that has not ended stays, marked with its age.
- An account in this state counts as unknown for launches: it is neither preferred nor refused.
- Apply the same rule to every reader: a figure from a window that has ended is never shown as current.

### 3. A Grok model that the bundled data lacks

`sdk/src/ai-catalog/seed/harness-models.ts` lists `grok-4.7-build-fast` for Grok Build. The bundled models.dev data does not have it, so `apps/api/src/modules/ai-catalog/__tests__/seed-bindings.test.ts` fails on main. Skip this part when main already has the repair.

- The tool offers this model, as its own model list shows, so the entry stays.
- Refresh the bundled data when models.dev has the model. Otherwise mark the entry as a model that only the tool offers, in the way `cursorBinding` or `junieAliasBinding` does for such models. Do not invent a price or a limit.
- Check with a test that a catalog sync accepts the entry.
- Do not weaken the failing test.

### 4. Database settings of the catalog sync

`pnpm ai-catalog:sync` stops with P1011 and P2021 when the database address lacks parameters, and reads only `PROJECTS_DATABASE_URL`.

- Before it connects, the script checks its settings and names what is missing or wrong, without printing the address.
- It uses the same function as `apps/api/src/db/index.ts` to build the connection, with the schema and TLS settings the API uses, so an address that works for the API works here.
- Do not add a second name for the variable. The error says which name is needed.

## Constraints

- Never open a token file, and never print one.
- Show the new state with the existing components for an unknown reading.

## Out of scope

Why Claude Code leaves the lines out.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change, with temporary home folders.
- Typecheck of `sdk`, `cli`, `mcp`, and of the web app if you touch it.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/12-local-tool-and-usage-checks.md`.
