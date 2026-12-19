# FastAPI through its OpenAPI document

## Context

876 Storage's API (`apps/storage-api` in the 876 monorepo) is Python FastAPI with `core/openapi.py`. Billing also has Python code beside its TypeScript. The draft plan ranked Python as future work.

## Decision

Phase 5 reads FastAPI services through the OpenAPI document they generate, exported to a file by a repository script, and imported by the existing `openapi` collector. A native Python route analyzer is not built.

## Rationale

FastAPI's generated OpenAPI is complete for routes, parameters and response models, and the collector already exists.

## Consequences

Storage and Billing need a committed or generated OpenAPI export. Phase 14 adds those scripts in the 876 monorepo.
