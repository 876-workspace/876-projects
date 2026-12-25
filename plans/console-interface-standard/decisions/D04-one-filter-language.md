# One filter language for lists

## Context

Projects has four filter shapes: `issueFilterSchema` (a tree with operators such as `isAnyOf`), and flat shapes for projects, initiatives and plans. Each has a `v: 1` field, its own URL encoding and its own editor. The issue filter builder alone is 883 lines.

## Decision

`ViewGroup` from `@876/projects/views` is the only list filter. The four older schemas, their `v` fields, the `f` URL parameter and their editors are deleted. The Linear-compatible API (`linear-compat.filters.ts`) translates to `ViewGroup`.

Issue fields with special meaning (`blocked`, `agentActive`, `needsVerification`, `hasDevelopmentLink`, `parent`, `label`) keep their present SQL. `issue-filter-query.ts` becomes the field map for the view compiler, not a second compiler.

## Rationale

One editor, one summary line and one set of tests. The product has not launched, so no compatibility layer is kept.

## Consequences

Saved rows need a conversion (D03). MCP and CLI issue list filters are separate query fields and do not change.
