# Tool calls keep a session alive

## Context
Orchestrator sessions with no process heartbeat are ended as lost after 15 minutes, even while they call 876 tools.

## Decision
Any authenticated 876 tool call from a bound session counts as activity, written at most once a minute. A session ended only as lost resumes when the same native session calls again. A session may end an earlier session of the same native session.

## Rationale
A tool call is direct proof that the agent is working.

## Alternatives considered
A longer timeout, which only delays the same error and keeps dead sessions on the board.

## Consequences
A session ended on purpose never resumes this way.
