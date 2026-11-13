---
id: D04
status: accepted
date: 2026-11-13
---

# D04: Each page kind describes one entity kind, and no page creates a fallback Code Module

## Context

`entityShapeForUnit` (`apps/api/src/modules/docs/docs.unit-entity.ts`) decides which entity a page creates when no entity owns its source. Today `business-rule`, `sdk-resource`, `sdk-method` and every unlisted page kind (`overview`, `architecture`, `module`, `symbol`, `component`, `cli-command`, `config`, `error`, `event`, `job`, `concept`, `how-to`, `decision`) create an entity of kind `module`. A `job` page therefore creates a Code Module, not a Worker, and a `config` page creates a Code Module named after the config file.

## Decision

The table in `guidance/definitions.md` §6 is the contract. In short:

- `feature`, `workflow`, `business-rule`, `endpoint`, `sdk-resource`, `data-model`, `job`, `integration` and `module` pages create an entity of the matching kind when none owns their source.
- `sdk-method` pages attach to the entity of their `sdk-resource`.
- `component` pages create a `component` entity only in a `ui-kit` container.
- Every other page kind attaches to the entity that owns its source paths or, failing that, to the entity of its container. It never creates an entity.
- When a page must attach and neither entity exists, `docs_write` fails with `projects/docs-unit-owner-not-found`, whose message tells the agent to run `docs_init` or create the owner.
- The table lives in the SDK as `DOCS_UNIT_ENTITY_SHAPE` (`sdk/src/docs-templates.ts`) so the API, the MCP tool text and the generated vocabulary document read the same data.

## Why

A page about configuration is not evidence of a new architectural concept. Today the map fills with Code Modules that no person chose, which is the opposite of rule 3 of the vocabulary ("not every file, folder, class").

## Rejected

- Keeping a fallback but naming it `component`: the same noise under another name.
- Silently attaching to the Project when no owner exists: pages would lose their place in the navigation.
