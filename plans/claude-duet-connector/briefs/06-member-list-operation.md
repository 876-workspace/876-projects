# Member list operation in the Projects API and MCP server

Issue: PROJ-782
Repository: 876-workspace/876-projects, branch feature/claude-duet-connector. Edit only there. Do not commit.
Another worker adds goal operations at the same time (Brief 07). Rebase on its changes to
`mcp/src/operations/catalog.ts` if it lands first.

Read `AGENTS.md` first, then the API rules it routes to.

## Objective

Issues and goal owners can be assigned by name ("Reassign BILLING-41 to Dana").

## Current code

No member or user operation in `mcp/src/operations/catalog.ts`.

## Target shape

A `member.list` operation in the Projects API (`/v1/organizations/:org/...`), the SDK and the MCP
catalog, with `project` and `query` filters. Each result has the person's ID, name and enough to tell
two people with the same name apart (such as email or handle, as the API already exposes). Permission
checks at the API boundary.

## Out of scope

The `list_members` connector tool (Brief 08).

## Verification

- [ ] `member.list` returns the organization's members, filterable by project and name
- [ ] The result lets Claude ask "which Dana" when two match
- [ ] API, SDK and MCP tests pass

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
