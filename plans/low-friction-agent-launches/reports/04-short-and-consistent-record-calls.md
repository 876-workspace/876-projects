# Short and consistent record calls

## Summary

A one-item create or update now answers with one record line (key, title and the stored value of each field sent) instead of the whole record, and `view: "detail"` brings the record back. Every record is named by one input (`project`, `goal`, `issue`, `plan`, `run`, `brief`, `type`, `search`) that takes a key, slug or id; ids are resolved once before the operation runs, and an unknown input names the one to use. `projects_describe` shows the title rule, the headings of each type and an example before a write, from the same table the checks use. The API refuses an agent's Issue without a description and lists the headings of its type, and it names every writing problem in one answer.

## Changes

### 1. Short answers

- `projects_write` takes `view: "short" | "detail"`. A successful one-item create or update answers with the operation line and one record line, for example `CONSOLE-12 — Fix workspace detail 404s: status in-progress`; its structured result is `id`, `key`, `url` when there is one, `changed` (each field sent with its stored value) and `warnings` when there are any. Deletes, links and archives keep their small tombstone, and a work handoff keeps its prompt, because those are the answer.
- `projects_session` takes `view`. `start` and `update` return the session id, key, Issue key, Run, stage, link and guidance; the account and machine list comes only with `view: "detail"`.
- Summary view (`gateway/projection.ts`) caps one record at 1,500 characters of JSON by shortening its longest texts, and never keeps a description.

### 2. One way to name things

- `mcp/src/tool-input.ts`, the one registration layer every operation passes through, publishes each record input under one name: `projectId` and `projectKey` as `project`, `goalId` and `goalKey` as `goal`, `issueId` and `issueKey` as `issue`, `planId` as `plan`, `runId` as `run`, `briefId` as `brief`, `typeKey` as `type`, and `q` as `search`. The handler still reads its own name. `projectId` and `typeKey` are still accepted, as the Brief allows; the published schema shows only the new names.
- `createReferenceResolver` in `gateway/resolve.ts` runs once in the registry before the operation: a project, Issue, Goal, Run or Brief given by key or slug becomes its id (by its retrieve call), so permission checks see the id. A Plan is passed as given: the API reads it by key or id within its project. A reference that cannot be read is passed on unchanged, so the operation answers for it.
- An unknown input names the closest valid one: "Unknown field `planId`; use `plan`".
- A Goal created without `key` gets one made from its name (`goalKeyFromName`).
- Callers in this repository moved to the new names: `gateway/context.ts` and the tests.

### 3. Rules shown before the write

- `RECORD_HEADINGS` in `sdk/src/work-lints.ts` holds, for each Issue type, Goal, Plan, Brief and Decision, the headings its check needs, the headings available and one short example; `TITLE_RULE` holds the title rule. `lintBriefStructure` reads the needed headings from it, with its messages unchanged.
- `projects_describe` for a create or update of those records adds the title rule and the headings of each type with an example (as text, and as `writing` in the structured result).
- The API's writing check (`platform/record-writing.ts`) names every problem in one message instead of the first.
- In a batch, the valid items are saved and the refused ones are listed with their index; MCP checks each item, and the API refuses per item.

### 4. Issues without a description

- The Issue controller marks a call as an agent's with `isAgentRequest` (the same signals as `hasAgentCallerSignals`). An agent's create without a description, or an update that clears it, is refused with `param: "description"`, the headings of its type and the example. People, in the web app or with their own sign-in, can still save an Issue without one.

## Changed files

- `mcp/src/tool-input.ts`, `lenient.ts`, `server.ts`, `goal-tools.ts`, `operations/registrar.ts`, `operations/registry.ts`
- `mcp/src/gateway/resolve.ts`, `write.ts`, `session.ts`, `describe.ts`, `projection.ts`, `context.ts`
- `mcp/src/__fixtures__/tool-surface.json`
- Tests: `mcp/src/gateway/references.test.ts` (new), `write.test.ts`, `session.test.ts`, `describe.test.ts`, `context.test.ts`, `mcp/src/goal-tools.test.ts`, `planning-tools.test.ts`, `execution-read-tools.test.ts`, `server.test.ts`, `tool-authorization.test.ts`, `operations/registry.test.ts`
- `sdk/src/work-lints.ts`
- `apps/api/src/platform/record-writing.ts`, `apps/api/src/modules/issues/issues.controller.ts`, `issues.service.ts`, `__tests__/issues.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `mcp: pnpm exec vitest run` | 1035 passed |
| `mcp: pnpm typecheck` | passed |
| `sdk: pnpm exec vitest run` | 2040 passed |
| `sdk: pnpm typecheck` | passed |
| `cli: pnpm typecheck` | passed |
| `apps/api: pnpm typecheck` | passed |
| `apps/api: pnpm exec vitest run src/modules/issues src/platform src/modules/plans src/modules/work-structure` | passed |
| Size of a status change (`write.test.ts`) | before: the whole record, more than 3 times larger; after: under 400 characters of JSON |
| A project key on every operation that takes a project (`references.test.ts`, a loop over the registry) | passed |
| A batch of three with one refused (`write.test.ts`) | passed |
| Summary of every read resource within 1,500 characters (`references.test.ts`) | passed |

Tool surface snapshot (`tool-surface.json`) changes:

- `projects_write` gains `view` (`short` or `detail`), for the full record of a one-item write.
- `projects_session` gains `view`, for the accounts and machines on start and update.

Existing tests whose expectation changed:

- `server.test.ts`: Issue create and update publish `type` and `goal` instead of `typeKey` and `goalId`; Goal list publishes `project`.
- `operations/registry.test.ts`: the ref of `plan.get` is `plan` instead of `planId`.
- `gateway/context.test.ts`: the context tool passes `project` instead of `projectId`.
- `gateway/session.test.ts`: `session.start` returns the fleet context only with `view: "detail"`.
- `planning-tools.test.ts`, `execution-read-tools.test.ts`, `tool-authorization.test.ts`: calls use `plan`, `brief`, `issue` and `search`.
- `apps/api/.../issues.test.ts`: two agent creates send a description.

## Deviations

- The inputs are renamed once, in the registration layer every operation passes through, instead of in each of the 327 operation schemas and their handlers. The published schemas show only the new names and the old ones are refused (except `projectId` and `typeKey`), so there is no second way to call; the handlers keep reading their own names. Renaming every handler would touch about 200 fields in `schemas.ts` and `handlers.ts` with no change in behaviour.
- The repository has no headings that an Issue, Goal, Plan or Decision must have: its guidance lists available sections and says simple Issues need none. The table keeps that: only Briefs need headings (Target design and Tests to write, still warnings), and the others list their available sections. Making them required would add a rule the Brief does not name.
- The one-item answer keeps the protocol's first line (`issue.update: CONSOLE-12 updated`) above the record line, because every gateway result must start with the operation line.
- References are resolved with each record's retrieve call; a reference that cannot be read goes on unchanged instead of being refused, so an operation that reads keys itself still works and an expired credential is still refused by its own check first.

## Known limitations

- An operation whose input schema is not a plain object (a transformed or refined schema) keeps its own input names; none of the record inputs above are on such a schema today.
- `search` is published for the 17 list operations that took `q`.
