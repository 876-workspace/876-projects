TITLE: Member list operation in the Projects API and MCP server
TYPE: Feature
SUMMARY: An operation that lists the people in an organization or project, so issues and goal owners can be assigned by name.

## Problem or use case

There is no member or user operation in the MCP catalog (`mcp/src/operations/catalog.ts`). Assigning issues and goal owners by name ("Reassign BILLING-41 to Dana") needs one. (read)

## Proposed capability

A `member.list` operation in the Projects API and MCP server, with project and query filters, returning each person's ID, name and enough to tell two people with the same name apart. It backs the `list_members` connector tool. Equivalent to Linear's list_users and Notion's notion-get-users.

## Context

Gap 6; build plan step 3. Size: S (inferred).

## Acceptance criteria

- [ ] `member.list` returns the organization's members, filterable by project and name
- [ ] The result lets Claude ask "which Dana" when two match
