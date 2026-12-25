# Documentation page text

## Objective

An agent reads the present text of a documentation page before it writes it, and one Brief can cover pages of two projects.

## Scope

Part A: `mcp/src/docs-reference-tools.ts` (beside `docs_page.search`, line 285), the catalog, `tool-policy.ts`, `mcp/src/gateway/read.ts` (`briefBodyPart`). The SDK has `docs.page` and `docs.pageByKey` in `sdk/src/resources/docs.ts` (lines 692 and 711).

Part B: `mcp/src/docs-unit-tools.ts` (lines 424 to 690), `mcp/src/authorization` or where `grant.projectId` of a Brief is made, and the API that makes it.

Part A suits a small model. Part B changes rights: a stronger model writes it, after Part A.

## Part A: read a page

- `docs_page.get` through `projects_read`. `refs` takes a page id, or `<project>/<page key>` as `docs_page.search` returns it. Check what the search returns, and make it return a value that `get` accepts.
- Summary: `key`, `title`, `kind`, `path`, `status`, `updatedAt`, the headings with their section keys, and the length of the text.
- `view: "detail"`: the text as Markdown, in parts of at most 12,000 characters, cut at a heading where possible. `cursor` gives the next part, as for a long Brief: generalise `briefBodyPart` instead of copying it.
- `fields: ["sections.<key>"]` or the filter `section` returns one section.
- A draft that waits for approval is shown to those who may read drafts, with `draft: true`.
- The rights are those of `docs_page.search`. A page that the caller may not read is not found.
- `docs.write` gets a check in its answer: when the page changed since the caller read it, say so. Do not refuse. Use the revision of the page if `docs.write` can carry one already.

## Part B: a Brief for two projects

Today a worker's documentation writes are refused with `Project '…' is outside the Brief's project scope` when the page is not in the Brief's own project.

- A Brief can name `docsProjects`: up to 5 project keys. Only an orchestrator with write rights in each of them can set it, checked when the Brief is saved.
- The worker's grant carries these ids. `docs.write`, `docs.check` and `docs.draft` accept the Brief's project and these.
- They give no other right in those projects: no Issues, no Runs, no settings.
- Source paths still have to be inside the Brief's scope.
- A call has pages of one project. Two projects are two calls. The refusal says which projects are allowed.

## Cases

| Call | Result |
| --- | --- |
| Page of 30,000 characters | Three parts, together the whole text |
| Unknown page, or not readable | Not found |
| Worker writes in a project of `docsProjects` | Written |
| Worker writes in another project | Refused, with the allowed ones |
| Worker changes an Issue in a project of `docsProjects` | Refused |
| An orchestrator without rights in a project names it | The Brief is refused |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.

## Out of scope

Page history, and the look of pages.

## Verification

- Each row as a test. Rights in `security.test.ts`.
- Typecheck of `mcp`, `sdk` and the API.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/11-documentation-page-text.md`, with a section per part.
