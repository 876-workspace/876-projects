---
id: D07
status: accepted
date: 2026-11-16
decided-by: user
---

# D07: Budgets are tests

## Status

Accepted (user, 2026-11-16: "yes all decisions accepted").

## Context

The existing test allowed the agent surface to grow from 45,000 to 86,000 chars in three steps, each raised in a phase report.

## Decision

`mcp/src/tool-surface-budget.test.ts` asserts:
- exactly six tools, with names, titles (top-level and `annotations.title`), descriptions and annotations equal to `plans/mcp-tool-surface/guidance/tools.json` (copied into `mcp/src/__fixtures__/tool-surface.json`);
- name + title + description + compact input schema ≤ 8,000 chars in total;
- every gateway result starts with its `agent-text.md` §5.1 first line;
- no `outputSchema` and no `$schema` key on any tool;
- server instructions ≤ 2,500 chars;
- `tools/list` identical before and after `projects_session start` with role orchestrator and after a feature change;
- every legacy tool name in `__fixtures__/legacy-tools.json` maps to a registry operation or a CLI command.

Raising a ceiling needs a new Decision.

## Rationale

A budget nobody enforces becomes a suggestion.

## Alternatives considered

- *Token count via a tokenizer*: no offline tokenizer for every vendor; chars are stable and proportional.

## Consequences

Changing a description is a deliberate edit to two files.
