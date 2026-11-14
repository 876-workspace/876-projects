---
id: D02
status: accepted
date: 2026-11-13
---

# D02: Modes, audiences and statuses keep their keys and get final definitions

## Context

The owner wants the terminology settled for the lifetime of the applications. These value sets exist with no definitions anywhere:

| Set | Values | Where |
| --- | ------ | ----- |
| Page mode | `overview`, `tutorial`, `how-to`, `reference`, `explanation`, `runbook`, `architecture` | `sdk/src/types/docs.ts` |
| Audience | `user`, `developer`, `operator`, `administrator`, `internal` | same |
| Page status | `stub`, `draft`, `verified`, `stale` | `DocsPage.unitStatus`, written in `apps/api/src/modules/docs` |
| Confidence | `observed`, `inferred` | `sdk/src/types/docs-units.ts` |
| Rule status | `specified`, `observed`, `undefined` | `business-rule` template |
| Entity depth | `stub`, `outline`, `documented` | `sdk/src/types/software.ts` |

No page kind uses the mode `tutorial`.

## Decision

- No key is added, removed or renamed.
- Each value gets the one-line definition in `guidance/documentation-standard.md` §4, stored in a new module `sdk/src/docs-vocabulary.ts` and shown by the reader as the tooltip of its badge.
- Entity depth is defined by the pages: `documented` means every page the organization's depth requires exists and none is a stub or stale (D06, D11). It is computed by the gaps computation and written on reconcile; agents no longer set it by hand.
- The generated document `docs/projects/software-vocabulary.md` gains a section for these sets.

## Why

The sets are already in stored data. Settling them means defining them, not changing them.

## Rejected

- Collapsing `overview` and `architecture` into `explanation`: both are stored on existing pages and constrained by a database CHECK (`20261017200000_docs_purity_contract`).
