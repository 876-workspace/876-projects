---
id: D05
status: accepted
date: 2026-11-13
---

# D05: Guide and map pages start in plain words; feature, overview and architecture templates are rewritten

## Context

The owner: "I don't have to understand the code I am reading, but I should be able to refer to documentation to see how it works."

- A page has `summary` (at most 160 characters) and template fields. Nothing asks for an explanation a non-developer can follow.
- The `overview` and `architecture` templates, the first pages anyone reads, have five fields each with no descriptions; `template()` gives them the generic text "observed … contract; state unknowns explicitly" (`sdk/src/docs-templates.ts`).
- The `feature` template has seven fields. It has no options, no effects, no failures, no permissions and no way to check the feature works. `entryPoints` is a list of strings, so a shortcut and an endpoint look the same.

## Decision

- `feature`, `overview`, `workflow` and `business-rule` each have a first field `purpose`, described as two to five sentences a person who does not read code can follow, with no file names, function names or jargon, and a first section "In plain words".
- The `feature` template is replaced by `guidance/documentation-standard.md` §6.1: sixteen fields, including structured `entryPoints` (`type`, `label`, `source`), `preconditions`, `options`, `effects`, `permissions`, `failures`, `variants`, `related`, `checkItWorks` and `examples`.
- The `overview` and `architecture` templates are replaced by §6.2 and §6.3, with every field described.
- Stored pages are not rewritten. A page written with the old template keeps its fields; the missing ones are reported the next time its source changes or in a documentation Run (D07, D11).
- The reader shows the plain-words section first on every page that has one, and the technical fields after it.

## To confirm before the child brief

Whether `src/features/docs/components/docs-fields.tsx` renders a field generically by value shape (then a `string[]` and an `{type,label,source}[]` both render) or by a per-field renderer keyed on the old `entryPoints` type.

## Why

Stripe's guides open with what you can do, in one paragraph, before any parameter. A page that opens with field tables teaches nothing to someone who cannot read the code.

## Rejected

- A separate "non-technical" page per feature: two pages about one feature drift apart.
- An audience preference that hides technical fields: the reader can collapse them; hiding them by setting loses the reference for the same reader a week later.
