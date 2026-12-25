# Agent context, repeated reports and catalog data

## Objective

An agent's first context call always answers, fits and names the right Issue; one final report gives one notice; and the catalog tests and sync run again.

## Scope

- `mcp/src/gateway/context.ts`, `context-sections.ts`, `projection.ts`, `read.ts`, `mcp/src/tool-output.ts`, `mcp/src/lenient.ts`, `mcp/src/operations/catalog.ts`
- `apps/api/src/modules/delivery/delivery.report-service.ts`, `delivery.notice-service.ts`, `delivery.context-service.ts`, `delivery.phase-context.ts`, `delivery.managed-delegation-service.ts`
- `sdk/src/ai-catalog/seed/harness-models.ts` and the bundled model data, `apps/api/src/scripts/sync-ai-catalog.ts`
- The tests beside these files

## Requirements

### 1. Context of a session without an Issue

The first `projects_context` of a session that a hook had started, with `include: ["assignment", "run"]` and no Issue or Brief, answered "The tool returned a response that did not match its declared schema" (`mcp/src/tool-output.ts`). After an Issue was set, it worked. It was seen once.

- Reproduce it first: compare the output schema of `context.execution` with the answer for a session on the no-Issue record. When you cannot, say so in the report, and still add the tests below.
- The section then says which session is running, and that it has no Issue or Brief.
- When an answer does not match its schema, log the path of the wrong field, without its value, and return the rest of the context.
- Test the assignment section for a session with no Issue, with an Issue only, with a Brief, and for one that has ended.

### 2. Size and Issue of the context

- `projects_context` with `view: "detail"` returned 111,000 characters for one Brief. Give the detail view limits too: 40,000 characters in total, the Brief's own text first and never cut below 25,000. A section that is cut ends with the call that reads the rest. `projects_read` of a Brief can return a long body in parts.
- The context of a Brief names the Issue of its phase. Today a Brief of a later phase shows the main Issue of the plan. Find where the assignment takes the Issue from the Run, and use the phase's Issue, then the Brief's, then the Run's. The execution's `assignedIssueId`, claims and status changes of a launch with that Brief use the same order, through one function. A phase with several Issues lists all of them, and the first is the assigned one.

### 3. Allowed fields in an error

- The error for an unknown filter or field lists every allowed one, taken from the operation's schema. For Issues it leaves out `q` today, on `filter: {"query": "..."}`. Test it in a loop over all list operations, and name `q` as the search field where there is one.

### 4. One notice for one final report

A worker filed three final reports with the same summary within a minute, and its parent got three notices. The notice is deduplicated by report id (`report:<id>` in `delivery.notice-service.ts`), and each filing makes a new report.

- Find out why the worker files again: a refused field, an unclear answer, or a retry after a timeout. Repair that cause, and name it in the report.
- A final report whose content equals the current one returns that report, and creates no new report and no notice. `delivery.report-service.ts` already compares two reports field by field; use that function.
- A changed final report replaces the earlier one and sends one notice that says "updated its final report".
- The answer to a saved report says plainly that it is saved and that nothing more has to be filed.

### 5. A Grok model that the bundled data lacks

`sdk/src/ai-catalog/seed/harness-models.ts` lists `grok-4.7-build-fast` for Grok Build. The bundled models.dev data does not have it, so `apps/api/src/modules/ai-catalog/__tests__/seed-bindings.test.ts` fails on main. Skip this part when main already has the repair.

- The tool offers this model, as its own model list shows, so the entry stays.
- Refresh the bundled data when models.dev has the model. Otherwise mark the entry as a model that only the tool offers, in the way `cursorBinding` or `junieAliasBinding` does for such models. Do not invent a price or a limit.
- Check with a test that a catalog sync accepts the entry.
- Do not weaken the failing test.

### 6. Database settings of the catalog sync

`pnpm ai-catalog:sync` stops with P1011 and P2021 when the database address lacks parameters, and reads only `PROJECTS_DATABASE_URL`.

- Before it connects, the script checks its settings and names what is missing or wrong, without printing the address.
- It uses the same function as `apps/api/src/db/index.ts` to build the connection, with the schema and TLS settings the API uses, so an address that works for the API works here.
- Do not add a second name for the variable. The error says which name is needed.

## Constraints

- Do not commit, push, stash, switch branches or start agents. The orchestrator commits after a review.
- No compatibility paths, second lists or version fields.
- Follow the testing rules in `.agents/rules/code`. Write only tests that catch a realistic mistake, and never weaken one to make it pass.
- Claude Duet builds Phases 1 to 12 at the same time, and changes some of the same files. Keep each change small and local, and do not reformat or move other code.

## Out of scope

New names for inputs, and shorter answers from writes. Phase 4 does both.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. Run packages that do not depend on each other at the same time.
- Typecheck of each package you touch, with `NODE_OPTIONS=--max-old-space-size=4096`.
- The same final report filed three times, also at the same moment, gives one report and one notice.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/14-agent-context-repeated-reports-and-catalog-data.md`, with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
