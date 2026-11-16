---
id: D07
status: proposed
date: 2026-11-16
decided-by: orchestrator (awaiting user)
---

# D07: Budgets are tests

## Status

Proposed (2026-11-16). Becomes accepted when the user approves the plan.

## Context

The existing test allowed the agent surface to grow from 45,000 to 86,000 chars in three steps, each raised in a phase report.

## Decision

`mcp/src/tool-surface-budget.test.ts` asserts:
- exactly six tools, with names, descriptions and annotations equal to `plans/mcp-tool-surface/guidance/tools.json` (copied into `mcp/src/__fixtures__/tool-surface.json`);
- name + description + compact input schema ≤ 8,000 chars in total;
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
