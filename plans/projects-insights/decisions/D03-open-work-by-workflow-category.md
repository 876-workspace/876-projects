# Open work is decided by workflow category

## Context

Home decides open Issues by workflow state category. My Work uses hard-coded `status` strings (`done`, `canceled`). Organizations can rename states.

## Decision

Everywhere in this delivery: open = workflow category `backlog`, `unstarted` or `started`; completed = `completed`; canceled = `canceled`; in progress = `started`. Resolve categories with `listWorkflowStates` (`apps/api/src/modules/work-structure`), never with state keys or names.

## Rationale

Correct for custom workflows, and the same rule in every metric and list.

## Alternatives considered

Status strings: wrong for renamed states.

## Consequences

Completion rate = completed / (all non-deleted Issues except canceled). Canceled work never counts as done.
