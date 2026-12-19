# Phone lists mount one body and load on scroll

## Context
`DataTable` mounts the table and phone rows together. Phone lists page with buttons. Lists are fetched in the browser.

## Decision
`ResourceList.Body` mounts exactly one of table, rows, cards or condensed list, chosen by `useSizeClass()` and the `layout` parameter. On `compact` it renders `@876/ui/phone-list` rows with scroll loading (`usePhoneListPages`, extended with an `AbortSignal` and an optional first page) and a bounded back-restore cache (rows, cursor, scroll position) keyed by URL and cleared on sign-out. Desktop keeps 20/50/100 pagination. The first page stays client-loaded in this plan; a server-rendered first page is a follow-up after the Phase 1 baseline is measured.

## Rationale
Halves mounted DOM on phones; matches Invoice's phone list behaviour; keeps scope bounded.

## Alternatives considered
Server-render the first page now: needs view resolution on the server for nine list pages; larger than this plan.

## Consequences
Delivers CON-135. Additive options to `usePhoneListPages` must keep Invoice's tests passing unchanged.
