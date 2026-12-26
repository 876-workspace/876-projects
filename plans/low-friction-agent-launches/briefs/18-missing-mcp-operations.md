# Missing MCP operations

## Objective

An agent can manage teams, webhooks, automation rules, budgets, templates and time entries through 876, as a person can on the screens.

## Scope

- `mcp/src/operations/catalog.ts`, `mcp/src/tool-policy.ts`, `mcp/src/tool-definitions.ts`, `mcp/src/schemas.ts`, and one new tool file for each group, in the way `mcp/src/goal-tools.ts` is built
- `sdk/src/resources/`, where a method is missing for a route that exists
- `cli/src/executions-command.ts`
- `mcp/src/knowledge-tools.ts` and the tools behind `docs.write`
- The tests beside these files

## Requirements

### 1. Operations

First check what exists, since the list comes from an older audit. The API routes and their permissions stay as they are.

| Resource | Operations |
| --- | --- |
| Issue | delete, with `confirm` |
| Time entry | update, delete with `confirm` |
| Template, for projects and Issues | create, update, delete with `confirm` |
| Automation rule | list, get, create, update, enable, disable, delete with `confirm` |
| Webhook endpoint | list, get, create, update, delete with `confirm`, test, and a list of deliveries |
| Project budget and rates | get, set |
| Team | list, get, create, update, retire, and list, add and remove members |

- When the API has no route for an operation, leave it out and name it in the report. Do not add API routes.
- Every operation has a capability in the tool policy. Reading needs a read right. Changing teams, webhooks, automation rules, budgets, rates or templates needs orchestrator rights. A worker may change only its own time entries.
- The API still decides with its own permission checks. A test shows that a refusal by the API reaches the agent as a refusal.
- A webhook's secret is shown once, when the API returns it at creation, and never in a list, a log or an error.
- Amounts keep the units and precision of the API. Billing owns rates and money: use its existing client and never calculate a price.
- Each has a short summary, described fields and one example.

### 2. The full report on the command line

`eight76 executions report <id>` prints the last report of an execution: title, result, body, checks and changed files. `--json` gives it as one document. When there is none, it says so and exits with 1.

### 3. Sources of a documentation page

`docs.write` reads source files from the checkout that the MCP server runs in, which may be behind. Read them from the caller's folder, when the caller names one, or from a commit given as `commit`, with `git show`. A path outside the repository is refused, also through a link. A file that is missing is named, with the place where it was looked for.

## Constraints

- Do not commit, push, stash, switch branches, merge or start agents. The orchestrator commits after a review.
- No compatibility paths, second lists or version fields.
- Follow the testing rules in `.agents/rules/code`. Write only tests that catch a realistic mistake, and never weaken one to make it pass.
- Claude Duet and other workers change this repository at the same time. Keep each change small and local, and do not reformat or move other code.
- Phase 4 renames inputs such as `projectId` to `project` everywhere. Use `project` in everything new.

## Out of scope

New API routes, screens and permissions.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. Run packages that do not depend on each other at the same time.
- Typecheck of each package you touch, with `NODE_OPTIONS=--max-old-space-size=4096`.
- The snapshot of the tool surface changes. Explain each added operation in the report.
- New tests: each operation's rights as a table, and `confirm` on every delete.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/18-missing-mcp-operations.md`, with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
