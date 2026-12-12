# Organization comes from the token's org_id

Issue: PROJ-777

## Context

The MCP server takes one organization from `PROJECTS_ORGANIZATION_ID`. An 876 access token carries one
`org_id`, chosen at sign-in.

## Decision

Each connector request works in the organization named by the token's `org_id`. Someone in several
organizations works in the one they chose when they connected. No organization argument on the tools.

## Rationale

Matches how the web app scopes a session; keeps tool inputs short.

## Alternatives considered

An organization argument on every tool: longer inputs and easy to get wrong.

## Consequences

Unchecked: how 876 picks `org_id` for a third-party client. Phase 4 checks it. Switching organization
means reconnecting.
