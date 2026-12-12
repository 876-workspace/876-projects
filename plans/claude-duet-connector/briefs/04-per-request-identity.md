# Per-request identity in the Projects MCP server

Issue: PROJ-777
Repository: 876-workspace/876-projects, branch feature/claude-duet-connector. Edit only there. Do not commit.
Decisions: D02, D06.
Starts after Brief 03.

Read `AGENTS.md` first.

## Objective

Every connector call acts as the signed-in person, in their organization, with their permissions.

## Current code

`mcp/src/config.ts` and `principal.ts` take one service key (`API_876_SECRET_KEY`), one organization
(`PROJECTS_ORGANIZATION_ID`), an optional default user (`PROJECTS_DEFAULT_USER_ID`) and scopes
(`PROJECTS_SCOPES`) from environment variables. One key and one default user act for everyone.

## Target shape

- On the HTTP entry, build each request's tools from the verified token's `sub` (user) and `org_id`
  (organization), from Brief 03's "who is calling" interface.
- Call the Projects API with the server's own service credential and pass the person's token in
  `x-actor-session-token` (`ACTOR_SESSION_TOKEN_HEADER` in `apps/api/src/http/person-attestation.ts`).
  The API verifies it again and applies the person's permissions.
- Keep the stdio entry working from its environment configuration.

## Constraints

- Check how 876 picks `org_id` for a third-party client and record it in the report (D06).
- Check that `issue.create` records the signed-in person as creator rather than the default user.
- No state shared between requests that could leak one person's identity to another.

## Out of scope

New tools (Brief 08).

## Verification

- [ ] Two people connected at once each act as themselves in their own organization
- [ ] Issues, goals and comments created through the connector show the signed-in person as author or creator
- [ ] The stdio server still runs from environment variables

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
