# Honour item references in the MCP server and repair its failing tests

Phase 8 · Issue PROJ-1170 · Also delivers PROJ-1171 and the MCP part of PROJ-1121

## Objective

A create call that names its parent record works, a list read with no matches says so, and the whole `@876/projects-mcp` test suite passes.

## Current state (2026-12-22)

- **PROJ-1170.** `inputFor` in `mcp/src/gateway/write.ts:124` copies an item's `ref` into the input only when the action is not `create`:

  ```ts
  if (item.ref !== undefined && op.action !== 'create') {
    if (!op.refParam) return { error: REF_NOT_SUPPORTED }
    input[op.refParam] = item.ref
  }
  ```

  `{"ref": "PROJ-1153", "input": {"body": "Text"}}` for `issue_comment.create` therefore fails with "ref: expected a valid value".
- **PROJ-1171.** `selectFields` in `mcp/src/gateway/projection.ts` (line 184) keeps only fields it finds. A list read with `fields: ["key", "title"]` that matches nothing returns `{}`, with no count.
- **Failing tests.** The full suite has 17 failing tests, the same with and without phase 2:

| File in `mcp/src` | Failing | First error |
| --- | --- | --- |
| `fleet.test.ts` | 5 | Expected text differs from the current fleet text |
| `gateway/session.test.ts` | 3 | `delegate.start: failed` (2); ending a direct child returns no error where the test expects one (1) |
| `operations/registry.test.ts` | 3 | Hosted Customers write is refused for invalid input before its permission; catalog and inventory lists differ; first required reference is undefined where `planId` is expected |
| `agent-session-tools.test.ts` | 1 | Starting a session is refused when the API returns newer fields |
| `gateway/describe.test.ts`, `knowledge-tools.test.ts` | 1 each | A resource summary is still `TODO(guidance)` |
| `server.test.ts` | 1 | `custom_field.create.key` has no description |
| `usage-tools.test.ts` | 1 | Expected text differs |
| `gateway/security.test.ts` | 1 | Two workflow operations answer Worker A differently from the removed profiles |

## Requirements

1. When a create action's own input has a `ref` parameter that names the parent record, pass the item's `ref` to it. For any other create action, refuse an item `ref` with a message that says so. Never drop it silently. When both the item and the input name a different record, refuse the call.
2. A list read with `fields` always keeps the total count and the paging fields, so no matches reads as zero matches.
3. Repair all 17 tests. For each, find the commit or pull request that last changed the behaviour and decide whether the code or the test is wrong. State which, and the evidence, in the report.
4. `gateway/security.test.ts` and the two permission cases in `registry.test.ts` and `gateway/session.test.ts` protect access. Treat a difference there as a code defect unless a Decision or merged pull request changed the permission on purpose. Never widen access to make a test pass.
5. Fill missing descriptions and summaries with real text, not placeholders.

## Boundaries

Phase 1 is changing `mcp/src/agent-session-tools.ts` and its test, `mcp/src/feature-policy.ts`, `mcp/src/tool-policy.ts` and `mcp/src/operations/catalog.ts`. Phase 3 is changing `mcp/src/plan-import-tools.ts`. Avoid those files. Where a repair needs one, make the smallest edit and list it in the report so the merge is easy. Phase 5 owns account naming in the fleet text: match the current text in `fleet.test.ts`, and do not change `mcp/src/fleet.ts`.

## Verification

New tests for items 1 and 2, then the full suite with `pnpm --filter @876/projects-mcp exec vitest run`, and typechecks of mcp and any other package you changed.

## Constraints

- Work only in `/root/wt/proj-repairs-p8` on branch `fix/mcp-item-references-and-tests` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/08-mcp-item-references-and-failing-tests.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.
