# Short and consistent record calls

## Objective

An agent that has never used 876 can read and write any record at the first try, and gets a short answer.

## Scope

- `mcp/src/gateway/write.ts`, `read.ts`, `describe.ts`, `projection.ts`, `resolve.ts`, `messages.ts`
- `mcp/src/schemas.ts`, `mcp/src/operations/`, `mcp/src/goal-tools.ts`, `planning-tools.ts`, `handlers.ts`, `lenient.ts`
- `sdk/src/work-lints.ts`, `apps/api/src/platform/record-writing.ts`, `apps/api/src/modules/issues/`, `apps/api/src/modules/plans/`
- The tests beside these files

Read `../plan.md` first.

## Requirements

### 1. Short answers

A successful write of one item returns the full record today, about 1,000 tokens for a status change, although a write of several returns only their keys. Make one item behave like several:

- The text is one line: the key, the title and what changed, for example `PROJ-12 — Customer list filters: status in-progress, priority high`.
- The structured result has `id`, `key`, `url` when there is one, the fields that were sent with their stored values, and any warnings.
- `view: "detail"` on `projects_write` returns the full record. Add that input.
- `projects_session start` and `update` return the session id, key, stage, link and the short guidance line. They return the account and machine list only with `view: "detail"`. `projects_context` stays the place for the full picture.
- `projects_read` with `view: "summary"` never returns a full description. Check the summary of every resource with a test that fails above 1,500 characters for one record.

### 2. One way to name things

- Every operation that takes a project accepts `project` with a key or an id. Inputs called `projectId` accept a key too. The published schema shows only `project`.
- The same for `goal`, `issue`, `plan`, `run` and `brief`: one input name each, taking a key, slug or id. Resolve in `mcp/src/gateway/resolve.ts`, once, before the operation runs.
- A Goal's `key` is made from its name when it is missing.
- `type` is accepted for `typeKey`. The published schema shows `type`.
- `search` works on Issues and on every resource whose list takes `q`.
- When an input name is not known, the answer names the closest valid one: "Unknown field `goal`; use `goalId`" style, using the new names.

This is not a compatibility layer: rename the inputs in the schemas and in every caller in this repository, including the command line, guidance texts, fixtures and tests. The SDK's own request types for the API stay as they are.

- The error for an unknown filter or field lists every allowed one, taken from the operation's schema. For Issues it leaves out `q` today, on `filter: {"query": "..."}`. Test it in a loop over all list operations, and name `q` as the search field where there is one.

### 3. Rules shown before the write

- `projects_describe` for a create or update of an Issue, Goal, Plan, Brief or Decision lists the headings that each type needs, the title rule, and one short valid example per type. Keep the headings in one table in `sdk/src/work-lints.ts`, and use that table for the check too, so they cannot differ.
- A refusal names the item, the field, the missing heading and the example, in one message with all problems at once.
- In a batch, valid items are saved and the refused ones are listed with their index. This holds for checks in the MCP server and in the API.

### 4. Issues without a description

- When an agent creates an Issue without a description, or clears one, refuse it and list the headings for its type. Check it in the API, so every agent surface has it. An agent is recognised as `hasAgentCallerSignals` in `apps/api/src/http/person-attestation.ts` does.
- People can still save a quick Issue without one, in the web app and with their own sign-in.

### 5. Context of a session without an Issue

The first `projects_context` of a session that a hook had started, with `include: ["assignment", "run"]` and no Issue or Brief, answered "The tool returned a response that did not match its declared schema" (`mcp/src/tool-output.ts`). After an Issue was set, it worked. It was seen once.

- Reproduce it first: compare the output schema of `context.execution` with the answer for a session on the no-Issue record. When you cannot, say so in the report, and still add the tests below.
- The section then says which session is running, and that it has no Issue or Brief.
- When an answer does not match its schema, log the path of the wrong field, without its value, and return the rest of the context.
- Test the assignment section for a session with no Issue, with an Issue only, with a Brief, and for one that has ended.

### 6. Size and Issue of the context

- `projects_context` with `view: "detail"` returned 111,000 characters for one Brief. Give the detail view limits too: 40,000 characters in total, the Brief's own text first and never cut below 25,000. A section that is cut ends with the call that reads the rest. `projects_read` of a Brief can return a long body in parts.
- The context of a Brief names the Issue of its phase. Today a Brief of a later phase shows the main Issue of the plan. Find where the assignment takes the Issue from the Run, and use the phase's Issue, then the Brief's, then the Run's. The execution's `assignedIssueId`, claims and status changes of a launch with that Brief use the same order, through one function. A phase with several Issues lists all of them, and the first is the assigned one.

## Constraints

- Do not weaken an existing rule to make a call pass.
- Permission checks run on the resolved id, never on the text the caller sent.
- No aliases beyond the ones named here.

## Out of scope

New record types and new rules for titles.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. The tool surface snapshot changes; update it and explain each change in the report.
- Typecheck of `sdk`, `mcp`, `cli` and `apps/api`.
- New tests: a project key on every operation that takes a project, as a loop over the registry; a batch of three with one refused; and the token size of a status change before and after.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/04-short-and-consistent-record-calls.md`.
