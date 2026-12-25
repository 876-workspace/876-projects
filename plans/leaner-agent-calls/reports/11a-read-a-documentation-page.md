# Read a documentation page

Status: final. Brief `impbrf_01a2ace11fa373fc8f6f9f8e9aa1bdec`. Changes are uncommitted in `/root/wt/lac-11a`.

## Summary

Agents can read the present text of a Docs page through `projects_read` before changing it. **A draft that waits for approval is not visible to a normal MCP caller**: the agent gets the published text, and a draft-only page reads as not found (see Known limitations).

A first attempt wrote the code and ended without filing its report in 876. This attempt reviewed that work, fixed section paging, reran the checks and filed the report.

## Changes

- `docs_page.get` (`mcp/src/docs-reference-tools.ts`) takes a page ID or `<project>/<page key>`. `docs_page.search` now returns keys in that form.
- The summary gives the metadata, headings and text length. `view: "detail"` returns Markdown in parts of at most 12,000 characters, with a cursor.
- One section is read by `filter.section` or `fields: ["sections.<key>"]`.
- `briefBodyPart` in `mcp/src/gateway/read.ts` became `bodyPart`, shared by `brief.get` and `docs_page.get`.
- `docs.write` adds a warning, and does not refuse, when a page changed since the caller read it.
- `docs_page.get` is in the operation catalog and in the tool policy with `documentation.read`.
- Fixed in this attempt: a section over 12,000 characters came back whole in the default view. With `fields` and `view: "detail"` it was cut without a cursor. Section reads now page in every view and keep the cursor.
- Tests cover the Brief cases, the rights and the warning. A changeset is added for `@876/projects-mcp`.

## Verification

All commands ran in `/root/wt/lac-11a` on the final code.

| Command | Result | Observed |
| --- | --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run --testTimeout=30000` | Passed: 129 files, 1137 tests | Yes |
| `pnpm --filter @876/projects-mcp typecheck` | Passed | Yes |
| `pnpm exec eslint` on the changed `mcp/src` files | Passed | Yes |
| `pnpm exec prettier --check` on the changed files | `mcp/src/gateway/security.test.ts` fails, as it does at `HEAD`, with the same differences. The others pass | Yes |
| New long-section test before the fix | Failed, as expected: 20,009 characters in one part | Yes |
| Read against a real API and database | The MCP tests mock the operator SDK. API routes were only read | Not run |
| `docs.check` workflow | Refused: "project is outside the authorized scope" | Not run |

At the default 5-second timeout, one earlier full run had 3 failures (the two shown were timeouts in `delegate-tools.test.ts` and `gateway/context.test.ts`), with the machine heavily loaded. The next run at the same timeout passed all 1136 tests.

## Deviations

- `mcp/src/operations/catalog.ts` was changed by hand. Its source, `plans/mcp-tool-surface/inventory.csv`, is not in this repository.
- Worker guidance says not to write agent-facing text that the Brief does not give. The Brief gives none, and the tool needs it, so it stays for the orchestrator to approve: the `pageGet`, `pageRef` and `section` descriptions in `docs-reference-tools.ts`, its not-found, unknown-section, missing-project and stale-read messages, and the changeset.
- `docs.write` carries no page revision, so the stale check compares a SHA-256 signature of the page taken at read time with a fresh read.
- `read.ts` now counts `matches` for the first line of `docs_page.search`, which reported the wrong count.
- A page has no `path` field, so `path` joins the parent titles and the title with ` / `.

## Known limitations

- The API shows pending drafts only to a verified user session with `docs.maintain`. Other callers fall back to the published page. This follows the Brief's rights rule, but it limits the objective when a draft is waiting.
- Read snapshots are in memory and are lost when the MCP server restarts. A change between the check and the write is not detected.
- A caller who writes a page twice without reading it again can get the warning for their own first write.
- A read by project ID followed by a write by project key can miss the warning.
- A part is cut at a heading only if one falls in the second half of the part; otherwise it is cut at 12,000 characters. A code line that starts with `#` and a space counts as a heading.

## Documentation

Not published. `docs.check` is outside this worker's authorized scope. For the orchestrator, the Brief predicts a module page and a business-rule page for `mcp/seed-service-mcp`. Rules to record: the draft fallback, the shared not-found answer, the 12,000-character parts and the stale-read warning.

## Follow-up

- Orchestrator: review the diff, approve the agent-facing text, publish the documentation and commit.
