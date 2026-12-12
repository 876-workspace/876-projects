TITLE: Per-request identity in the Projects MCP server
TYPE: Refactor
SUMMARY: Replace the single service key, organization and default user from environment variables with the signed-in person's identity on every call.

## Current structure

`mcp/src/config.ts` and `principal.ts` take one service key (`API_876_SECRET_KEY`), one organization (`PROJECTS_ORGANIZATION_ID`), an optional default user (`PROJECTS_DEFAULT_USER_ID`) and scopes (`PROJECTS_SCOPES`) from environment variables. One key and one default user act for everyone. That suits one person's coding agent, not a connector many people sign in to. (read)

## Target structure

- Build each request's tools from the verified token's `sub` (user) and `org_id` (organization).
- Call the Projects API with the server's own service credential and pass the person's token in `x-actor-session-token` (`ACTOR_SESSION_TOKEN_HEADER` in `apps/api/src/http/person-attestation.ts`). The API verifies it again and applies the person's own permissions, so the connector can never do more than they can in the app. (read for the header; flow inferred)
- Keep the stdio entry working for coding agents with its environment configuration.

## Constraints

- Someone in several 876 organizations works in the one chosen at sign-in, because the token carries one `org_id`. Check how 876 picks `org_id` for a third-party client. (inferred)
- Check that `issue.create` records the signed-in person as creator rather than the default user.

## Context

Gap 2; build plan step 2. Size: M (inferred). Depends on the HTTP entry point.

## Acceptance criteria

- [ ] Two people connected at once each act as themselves in their own organization
- [ ] Issues, goals and comments created through the connector show the signed-in person as author or creator
- [ ] The stdio server still runs from environment variables
