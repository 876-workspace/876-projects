# Projects-run checks outside this Goal

## Context

A proposal showed reports with typecheck, test and build results as runtime evidence that overrides an agent's claim. Under D02 a Rex exit code cannot count as verification.

## Decision

Projects launching its own checks and recording them with semantic-capable provenance belongs to the Goal Heavy commands coordinated by the daemon, with its own Decision on evidence. Rex may later be the runtime that executes those checks.

## Consequences

This Goal stays about process lifecycle.
