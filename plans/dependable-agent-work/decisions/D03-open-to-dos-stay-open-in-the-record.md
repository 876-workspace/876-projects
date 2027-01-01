# Open to-dos stay open in the record

Status: agreed

## Context

Ending a session as completed sets every open to-do to done.

## Decision

Only the agent marks a to-do as done. An open to-do of an ended session becomes skipped, for every outcome. Ending a session with open to-dos is allowed, and the answer names how many were skipped.

## Consequences

Progress in the live view can end below 100 percent for a completed session. That is true.
