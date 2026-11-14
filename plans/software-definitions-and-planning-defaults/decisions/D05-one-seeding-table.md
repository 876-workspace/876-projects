---
id: D05
status: accepted
date: 2026-11-13
---

# D05: One table decides what a detected container becomes

## Context

Two tools seed the Software map and disagree:

| Detected | `docs_init` (`docs.init.ts`, `ENTITY_MAPPING`) | `software_structural_seed` (`software.seed.ts`, `ROOT_DEFAULTS`) |
| -------- | ----------------------------------------------- | ----------------------------------------------------------------- |
| a web application | `application`, `product-feature` | `service`, `service-runtime` (under a separate application anchor) |
| a package | `package`, `sdk-library` | `module`, `generic` |
| an SDK | `package`, `sdk-library` | `module`, `sdk-library` |
| an API | `service`, `http-api` | `subsystem`, `http-api` |

`docs_init` is the tool the guidance names (`projects/progressive-docs`, orchestrator defaults).

## Decision

- One exported table, `SOFTWARE_CONTAINER_SHAPE` in `sdk/src/docs-templates.ts` beside `DOCS_PROJECT_TYPES`, maps each `DocsProjectType` to an entity kind and profile, or to a skip reason. Its content is `ENTITY_MAPPING` as it is today (`guidance/definitions.md` §7).
- `docs_init` reads it. `software_structural_seed` maps its five root kinds onto it: `app` → `web-app`, `service` and `api` → `service-api`, `package` and `sdk` → `library-sdk`.
- Top-of-map rule: a product is one Application. When a product has several deployables, each deployable is a Service under that Application. When it has one, only the Application is recorded. `software_structural_seed` keeps creating its application anchor; a root of kind `app` whose path equals the anchor's is the anchor itself and creates no second entity.
- Existing rows are not rewritten automatically, except those D02 and D04 name. Proposed stubs that an agent or person already reviewed keep their kind.

## To confirm before the child brief

`seedStructuralMap` (lines 81–309 of `software.seed.ts`) was read only around the anchor creation. Confirm how a root is parented and whether a root may equal the anchor path before writing the step that merges them.

## Why

The same repository must not produce two different maps depending on which tool an agent called first.

## Rejected

- Removing `software_structural_seed` now: its callers outside the MCP tool were not checked. Filed as a follow-up Issue (plan §10).
