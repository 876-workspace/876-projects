---
id: D07
status: accepted
date: 2026-11-13
---

# D07: A page with missing required fields does not close its requirement

## Context

The guide tells agents to "Fill every template field". Nothing checks it. `docsUnitInputSchema` (`sdk/src/types/docs-units.ts`) types `fields` as `z.record(z.string(), z.unknown())`, and the only use of `DOCS_TEMPLATES` in the write path is to read a page's mode (`apps/api/src/modules/docs/docs.units.repository.ts`). A page with `fields: {}` is accepted and counts as documentation.

## Decision

- One function in the SDK, `missingDocsFields(kind, fields, depth)` in `sdk/src/docs-templates.ts`, returns the names of fields required at that depth that are absent, `null`, an empty string, or a string that only says "unknown" with no reason.
- An empty array is accepted: "none" is a valid answer for a list.
- `docs_write` always saves the page. Its result lists the missing fields per unit (`guidance/agent-text.md` §3).
- A page with missing fields has the gap state `incomplete`. It does not resolve a docs requirement, in `docs_check` or in the completion gate (D08), and it does not count as documented in coverage (D11).
- Pages written before this change are evaluated the same way, but only when their source changes or in a documentation Run. Nothing is reported on untouched pages.

## Why

Structured fields are what the reader turns into tables and diagrams. A depth level that names required fields means nothing unless the fields are checked.

## Rejected

- Rejecting the write: an agent that has four of five fields should not lose the four.
- Checking prose sections for length: length is not content.
