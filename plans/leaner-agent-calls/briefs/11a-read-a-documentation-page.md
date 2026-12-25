# Read a documentation page

## Objective

An agent reads the present text of a documentation page through `projects_read` before it changes it.

## Scope

- `mcp/src/docs-reference-tools.ts`, beside `docs_page.search` (line 285)
- `mcp/src/operations/catalog.ts` and `mcp/src/tool-policy.ts`
- `mcp/src/gateway/read.ts` (`briefBodyPart`)
- `mcp/src/docs-unit-tools.ts`: only the answer of `docs.write`, for the last requirement

The SDK already has `docs.page` and `docs.pageByKey`, in `sdk/src/resources/docs.ts` (lines 692 and 711). Add no route and no right.

`catalog.ts` is generated. Change its source as the note at its top says. If that source is not in the repository, change the file by hand and name it in the report.

## Requirements

- `docs_page.get` through `projects_read`. `refs` takes a page id, or `<project>/<page key>` as `docs_page.search` returns it. Check what the search returns, and make it return a value that `get` accepts.
- Summary: `key`, `title`, `kind`, `path`, `status`, `updatedAt`, the headings with their section keys, and the length of the text.
- `view: "detail"`: the text as Markdown, in parts of at most 12,000 characters, cut at a heading where possible. `cursor` gives the next part, as for a long Brief: generalise `briefBodyPart` instead of copying it.
- `fields: ["sections.<key>"]` or the filter `section` returns one section.
- A draft that waits for approval is shown to those who may read drafts, with `draft: true`.
- The rights are those of `docs_page.search`. A page that the caller may not read is not found.
- `docs.write` gets a check in its answer: when the page changed since the caller read it, say so. Do not refuse. Use the revision of the page if `docs.write` can carry one already.

## Cases

| Call | Result |
| --- | --- |
| A page of 30,000 characters, `view: "detail"` | Three parts, which together are the whole text |
| The same page in the summary | Headings and length, without the text |
| One section by its key | Only that section |
| A key that `docs_page.search` returned | The page |
| Unknown page, or one that the caller may not read | Not found, with the same words for both |
| A draft, read by someone who may not read drafts | Not found |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.

## Out of scope

- Which projects a worker may write to. Part B (`11b-documentation-of-two-projects.md`) changes that. Do not touch `grant.projectId` or the check of the Brief's project.
- Page history, and the look of pages.

## Verification

- Each row as a test in the test file of the documentation tools. The rights in the form of `mcp/src/gateway/security.test.ts`.
- `vitest run` for these files and `src/gateway/read.test.ts` in `mcp`, and the MCP typecheck.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/11a-read-a-documentation-page.md`.
