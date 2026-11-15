---
id: D25
status: accepted
date: 2026-11-13
---

# D25: Reference pages are laid out like Stripe's: description and types in the centre, code on the right

## Context

The owner: SDK documentation "should be just as how Stripe documents their SDKs … it says 'create a customer', and it has it in the centre where it has a description, it has the data types, the objects shown. And then over to the right, it also shows the API or SDK documentation."

The reader has a code panel, an API explorer and a reference component (`src/features/docs/components/docs-code-panel.tsx`, `docs-api-explorer.tsx`, `docs-reference.tsx`). What they render for `sdk-resource`, `sdk-method` and `endpoint` pages was not read.

## Decision

Every reference page for something callable (`endpoint`, `sdk-method`, `symbol`, `cli-command`) has the same two-column layout on wide screens:

| Centre | Right |
| ------ | ----- |
| The name as a caller says it ("Create a customer") | The call: signature, or method and path |
| One paragraph: what it does | A request or usage example |
| Parameters: name, type, required or optional, default, meaning; nested fields indented | The response or return value for that example |
| Returns: type and meaning | |
| Errors: code and when | |

- An object page (`sdk-resource`, `data-model`) has the description and every attribute with its type in the centre, and one example of the object on the right.
- On a narrow screen the right column follows each block it belongs to.
- A resource's pages are listed together in the order: the object, then create, retrieve, update, list, delete, then the rest alphabetically.
- The layout is built from template fields, so generated pages (D09) and written pages look the same. No new field is needed: `signature`, `parameters`, `returns`, `errors`, `examples`, `object`, `params`, `responses`, `example` exist.
- The reader shows the page's trust line (D15) above both columns.

## To confirm before the brief

What `docs-reference.tsx`, `docs-code-panel.tsx` and `docs-api-explorer.tsx` already render. The brief changes only what differs from the table above.

## Why

A fixed layout is why Stripe's reference can be scanned: the eye learns where the type is and where the example is, once.

## Rejected

- A separate SDK documentation site: the reader already has the parts, and one reader keeps trust, decisions and features one link away.

## Amendments

- 2026-11-14: [D28](D28-reference-sets-read-like-stripes-api-reference.md) adds how a whole reference doc set is navigated (resources, then object and the five standard operations) and where its content comes from (generated first). The layout here is built in Phase 16c, which replaces Phase 8d. The resource order is computed by the API (Phase 16a), not by the web.
