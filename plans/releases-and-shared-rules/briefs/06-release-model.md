# Phase 06: release model (index)

Decisions: D07 (release unit, one version per Release), D08 (four records), D09 (bill of materials), D12 (notes
storage), D17 (defaults). Plan §10 has the field lists; the child briefs repeat what they need.

| Brief                                    | What                                                             | Worker         | Order     |
| ---------------------------------------- | ---------------------------------------------------------------- | -------------- | --------- |
| [06a](06a-release-schema-and-service.md) | Prisma models, migration, repository, service rules, permissions | Codex Sol high | first     |
| [06b](06b-release-api-and-sdk.md)        | HTTP routes, SDK resources and types                             | Codex Sol high | after 06a |
| [06c](06c-release-mcp.md)                | MCP tools from `guidance/mcp-tools.md`                           | Codex Sol high | after 06b |

Done when: a unit can be created, a draft prepared from change entries, moved to candidate and released, a deployment
recorded, and the derived views (current production version, behind, pending) return correct values in integration
tests; scenario I passes.
