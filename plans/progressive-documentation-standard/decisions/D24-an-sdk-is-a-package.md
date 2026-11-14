---
id: D24
status: accepted
date: 2026-11-13
---

# D24: An SDK is a Package, documented where its source lives; it gets its own Project when it gets its own repository

## Context

The owner is considering whether SDKs should be Projects. The SDKs will be standalone and versioned; a consumer may stay on an older version; the monorepo will later be split into repositories per application and possibly per SDK, because a change to one SDK now refires deployments it should not. The split is not part of this work.

On the Software map an SDK is a Package (definitions plan D06: a Package that is the typed client of a Service or an Application records `consumes`). Relations can cross Projects (definitions plan D07). `sdk-method` pages have a `since` field.

## Decision

- An SDK is a **Package** entity. It is never a kind of Project.
- It is documented in the Project that owns its source today. In the monorepo that is the Project of the product or service it belongs to.
- **It gets its own Project when it gets its own repository**, release cycle and backlog. The rule is the same as for any shared software (definitions plan D07): one owner, documented once, consumers relate to it across Projects. Until then, a separate Project would only duplicate the map.
- **Versions.** The Package entity records the version its manifest states, in `attributes.version`, set by `docs_init` and refreshed by the `typedoc` generator. A consumer's relation to the Package records the version it uses in the relation's note until relations have a version field. Pages describe the current version; `sdk-method.since` records when a method appeared. Versioned documentation (reading the pages of an older version) is a follow-up Issue: it needs page revisions tagged by release, which `DocsBaseline` (a tagged set of page revisions) already models.
- When the monorepo is split, a Package and its pages move to the new Project. Moving entities between Projects is a follow-up Issue filed now, so the split does not start from empty documentation.

## Why

"Is it a Project?" is a question about work: who owns the backlog. "What is it?" is a question about software, and the answer is Package either way. Tying the Project to the repository keeps both answers stable through the split.

## Rejected

- A Project per SDK now: twelve Projects whose work is still planned and shipped with their products.
- Versioned pages now: no consumer is on an older version until the SDKs are released separately.
