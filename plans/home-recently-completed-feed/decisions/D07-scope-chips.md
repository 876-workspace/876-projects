# Scope chips

## Context

The owner wants an organization-wide view, and also asked for "projects the person is a member of".

## Decision

Three chips: Everyone (default), My projects (projects where the viewer has a `ProjectMember` row, the same filter as the Home projects card's `memberUserId`), Mine (issues assigned to the viewer). The chip applies to rows and the count. The choice is kept in the URL (`?completed=everyone|projects|mine`) so a reload keeps it.

## Rationale

Everyone answers "what just happened"; the other two narrow it without another page.

## Alternatives considered

A saved per-user preference: needs storage for a small setting.

## Consequences

Switching chips refetches only this card through a web API route, not the whole Home snapshot.
