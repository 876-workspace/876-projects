# Assignee is the person the agent works for

## Context

An agent session has no assignee of its own. Agents act through API and MCP calls made with a session token, and Runs record who created them (`createdByUserId` on the Run, resolved by `resolveRunCreatorUserId` in `apps/api/src/modules/delivery/delivery.controller.ts`).

## Decision

The automatic assignee is, in order: the creator of the Run the acting session belongs to, then the human owner of the token making the call. If neither exists, nothing is assigned. An agent or service identity is never assigned.

## Rationale

The Run creator is the person who asked for the work, and workers launched under a Run inherit it, so every worker on one Run resolves to the same person.

## Consequences

Direct API calls from a personal token assign the token owner. Calls from a service token with no Run assign nobody.
