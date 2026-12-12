# No delete tools on the connector

Issue: PROJ-778

## Context

The operation catalog includes `goal.delete` and other deletes. Claude Duet writes only when the
person's message names the target and details, and treats tool results as data.

## Decision

The connector exposes no delete tools. Deletes stay in the app. Dependencies and relations, cycles,
initiatives, plans, docs, time and agent-session tools are also left out of the first release; each can
be added later as one more typed tool.

## Rationale

A wrong delete through a chat is hard to undo; nobody asked for it.

## Consequences

"Delete this issue" in Claude Duet gets a pointer to the app.
