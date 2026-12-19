# Docs stay in 876 Projects

## Context

Repositories hold the code and contracts. 876 Projects already holds pages, revisions, collectors and coverage (`apps/api/prisma/schema/docs.prisma`). Repositories may keep only `.agents/adr/`, `GLOSSARY.md` and `GLOSSARY-MAP.md`, synced by `eight76 knowledge sync`.

## Decision

876 Projects stays the only home of product and technical documentation. Source code, schemas and OpenAPI files remain the evidence pages are checked against.

## Consequences

No docs site and no `docs/` folders. Agents read references through the API, SDK, CLI and MCP.
