# Who sees machine and account in the live view

Status: accepted

## Context

The team scope shows every running agent in the organization. Machine, account and process details are not for every member.

## Decision

Those details appear for the viewer's own agents, for organization owners and admins, and for service credentials. An agent whose owner is unknown is not treated as the viewer's own.

## Rationale

PROJ-1086 asks for this limit. Pull request #513 treated an unknown owner as the viewer, which showed those details to any member.

## Alternatives considered

- Show the details to every member: PROJ-1086 rules it out.

## Consequences

The API removes the details. Clients do not filter them.
