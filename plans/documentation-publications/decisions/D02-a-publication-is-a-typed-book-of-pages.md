# A publication is a typed book of pages

## Context

`DOCS_SETS` in `sdk/src/docs-templates.ts` gives each project one fixed set per key, joined by page kind. CRM has two SDKs and can only show one SDK reference. Errors have no set.

## Decision

A publication is a record inside a project with a kind (`api-reference`, `sdk-reference`, `error-reference`, and the existing set keys), a title, a slug, an optional subject entity (the SDK package or API service it documents), visibility and profile. Pages belong to exactly one publication. Doc set keys become publication kinds.

## Rationale

The owner expects "Projects API reference" and "Projects SDK reference" as things to open, each with its own sidebar. A subject entity lets one project hold one SDK reference per SDK.

## Consequences

Every page is migrated into the publication of its current set. Provisioning is idempotent on project, kind and subject entity.
