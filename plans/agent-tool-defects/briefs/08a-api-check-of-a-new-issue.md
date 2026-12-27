# API check of a new Issue

Issue: PROJ-1475. Branch: `fix/dry-run-of-a-new-issue`. Report: `reports/08a-api-check-of-a-new-issue.md`

## Objective

A dry run of `issue.create` asks the API the same questions as the real call, so it refuses an unknown type or a Goal of another project with the same code and text. Nothing is written.

This Brief replaces Brief 08, whose scope could not reach the rules. They live in the API, not in the MCP handler.

## Scope

- `apps/api/src/modules/issues/`: service, routes or controller, validators
- the SDK client of Issues in `sdk/src`
- `mcp/src/schemas.ts`, `mcp/src/handlers.ts` and, when the flag needs it, `mcp/src/gateway/write.ts`
- the registrations that a new route needs (OpenAPI, permission or route lists), and the tests beside each file

## Current code

- `create()` in `issues.service.ts` checks the project, labels, type, parent, Goal, task list, cycle, release, custom fields and layout. It starts to write after `createLayoutCheck` (near line 925).
- `handleIssueCreate` in `mcp/src/handlers.ts` calls the API and turns the unknown-type error into the list of types with `issueWriteError`.
- `write.ts` line 143, `nativeDryRun(op)`: when the input schema of an operation has a dry-run flag, a dry run calls the real handler with that flag. Today `issue.create` has none, so only its shape is checked.

## Requirements

1. The API gets `POST` `/issues/check` beside the create route, with the body, access checks and permission of create. It answers `{ object: 'issue.check', valid: true }`, or the error that create would give.
2. It runs the checks of `create()` itself, up to the first write. Do not copy a rule. Stop before the write with an internal option of the service that no public body can set, or move the checks into one function that both use. Choose the smaller diff.
3. Read each function on that path. None may write, take a number, send an event or use an idempotency key during a check. Name in the report any that did, and how you avoided it.
4. The SDK gets `issues.check(organizationId, input)`.
5. The MCP input of `issue.create` gets the native flag that `nativeDryRun` recognizes. With it, `handleIssueCreate` calls `check` in place of `create`, and errors go through `issueWriteError`. The count of ungrouped Issues does not change.
6. When the check fails for a reason other than a refusal (network, timeout, 5xx), the dry run answers ok with the note "type and Goal were not checked".
7. A dry run still checks the shape, the title and the sections as before.
8. Other operations are unchanged. Add no version field.

## Tests to write

- API: an unknown type and a Goal of another project are refused with the codes of create, a valid body answers `valid: true`, and no Issue is created in any of the three.
- MCP: a dry run with an unknown type gives the text with the list of types. A valid one is ok and calls `check`, never `create`. A network failure is ok with the note.

## Verification

- `pnpm exec vitest run src/modules/issues --maxWorkers=2` in `apps/api`
- `pnpm --filter @876/projects-mcp exec vitest run src/gateway/write src/handlers --maxWorkers=2`
- The SDK tests of Issues, and the tests that list routes or operations, when you changed such a list.
- Do not run a typecheck: the orchestrator runs it. Do not commit. Read `guidance/worker-rules.md` of this plan first.
