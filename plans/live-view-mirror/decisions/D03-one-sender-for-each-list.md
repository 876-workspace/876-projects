# One sender for each list

Status: agreed

## Context

The hooks, the agent service and the tool `projects_session` each replace the whole list of a session. The last one wins.

## Decision

A list has one source, stored with the session: `tool` or `hand`. Once the machine has reported a list of the tool, the source is `tool`, and a list by hand is not stored. The answer of `projects_session` says so and still saves the links of a to-do to its workers and its Issue. Without a list of the tool the source is `hand`, as for most sub-agents of Claude Code.

While the agent service answers, only it sends. When it does not answer within 300 ms, the hook sends the same whole state itself.

## Consequences

The mark `tapped`, which silenced the hooks without end, goes away.
