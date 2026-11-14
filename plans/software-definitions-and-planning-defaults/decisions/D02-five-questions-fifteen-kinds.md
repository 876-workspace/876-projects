---
id: D02
status: accepted
date: 2026-11-13
---

# D02: Five questions, fifteen kinds, and Business Rule becomes a kind

## Context

`SOFTWARE_ENTITY_KINDS` has fourteen kinds in a flat list (`sdk/src/types/software.ts`). The agent guide `projects/progressive-docs` already teaches "Business rule" as a level of the breakdown, but a business rule is stored as kind `module` with profile `business-rule` (`apps/api/src/modules/docs/docs.unit-entity.ts`, `entityShapeForUnit`). Decisions can reference a `software-entity` with the relation `governs` (`sdk/src/types.ts`, `decisionTargetTypeSchema`), so a rule that is not its own entity cannot be governed by a Decision on its own.

## Decision

- Add the kind `business-rule`, placed after `workflow` in `SOFTWARE_ENTITY_KINDS`.
- Group the fifteen kinds into five families, each named by the question it answers:

| Family | Question | Kinds |
| ------ | -------- | ----- |
| `product` | What can someone do? | `application`, `area`, `feature`, `ui-surface` |
| `architecture` | What owns rules, data and code? | `subsystem`, `module`, `component` |
| `runtime` | What runs? | `service`, `worker` |
| `contracts` | What is promised to others? | `api-resource`, `data-model`, `integration`, `package` |
| `behaviour` | What happens, and by which rules? | `workflow`, `business-rule` |

- The family is derived from the kind by `softwareKindFamily(kind)` in `sdk/src/software-vocabulary.ts`. It is not a column and not an input.
- "What was chosen, and why" is a Decision linked with `governs`. It is not a family and not a kind.
- An algorithm, engine or pipeline is a Subsystem. Its sequence is a Workflow under it; each formula or policy is a Business Rule under it.
- Existing rows with kind `module` and profile `business-rule` are changed to kind `business-rule` by a data migration (Phase 2).

## Why

Five questions are short enough for a person to remember and for an agent to apply in order (`guidance/definitions.md` §4). Making Business Rule a kind lets a Decision govern one rule, which is how `specified` versus `observed` becomes checkable.

## Rejected

- A `process` or `algorithm` kind: both are a Subsystem plus a Workflow plus Business Rules; a kind for them would overlap all three.
- Storing the family: it can never differ from what the kind implies.
- Fewer kinds by merging `component` into `module`: both are in use and the difference (one unit versus a boundary) is real.
