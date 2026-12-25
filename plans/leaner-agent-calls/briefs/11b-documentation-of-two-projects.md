# Documentation of two projects

## Objective

A worker with one Brief writes and checks documentation pages in each project that the Brief names, and gets no other right there.

## Scope

- `mcp/src/docs-unit-tools.ts`: `docs.check` (line 424) and `docs.write` (line 549), above all the check of `grant.projectId` (line 600)
- Where the grant of a Brief is made: `delegationTokens` in the API and `config.principal.grant` in `mcp/src/`. Find both with `git grep -n "briefScopePaths"`
- `Brief` in `apps/api/prisma/schema/delivery.prisma`, its schemas in the SDK, and the plan import, which reads Briefs from files

Part A (`11a-read-a-documentation-page.md`) changes the same tool file. Start after it is merged into `feature/leaner-agent-calls`.

## Requirements

Today a worker's documentation writes are refused with `Project '…' is outside the Brief's project scope` when the page is not in the Brief's own project.

- A Brief can name `docsProjects`: up to 5 project keys. Only an orchestrator with write rights in each of them can set it, checked when the Brief is saved.
- The worker's grant carries these ids. `docs.write`, `docs.check` and `docs.draft` accept the Brief's project and these.
- They give no other right in those projects: no Issues, no Runs, no settings.
- Source paths still have to be inside the Brief's scope.
- A call has pages of one project. Two projects are two calls. The refusal says which projects are allowed.
- A grant that already exists does not change when the Brief changes. The new projects apply to the next worker. Say so in the answer when an orchestrator edits a Brief with a running worker.
- When an orchestrator loses its rights in a project, workers that it launched keep theirs only until their token ends. Look up how the Brief's own project behaves, and do the same.
- `docs_page.get` and `docs_page.search` follow the same list for workers.

## Cases

| Call | Result |
| --- | --- |
| Worker writes in the Brief's own project | Written, as today |
| Worker writes in a project of `docsProjects` | Written |
| Worker writes in another project | Refused, with the allowed ones |
| Worker changes an Issue or reads a Run in a project of `docsProjects` | Refused |
| An orchestrator without write rights in a project names it | The Brief is refused |
| Six projects, or a project of another organization | The Brief is refused; the second as not found |
| Pages of two projects in one call | Refused; nothing is written |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.

- Rights are checked in the API as well as in the MCP server. The list in the token is never taken from the call.

## Out of scope

Reading a page (part A), and page history.

## Verification

- Each row as a test, with rights in `mcp/src/gateway/security.test.ts` and a database test in the API.
- The migration on an empty database and on one with Briefs.
- Typecheck of `mcp`, `sdk` and the API.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/leaner-agent-calls/reports/11b-documentation-of-two-projects.md`.
