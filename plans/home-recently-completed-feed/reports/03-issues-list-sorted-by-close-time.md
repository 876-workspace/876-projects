# Issues list sorted by close time

## Summary

Add Closed to the existing Issues ordering control. The API sorts by `completedAt DESC NULLS LAST, id DESC` and preserves that order across both cursor directions.

## Changes

- Add `completed` to the API query and SDK order registry. The existing URL decoder and client forward it.
- Use a date and ID keyset for the new sort and read the cursor anchor inside the same tenant and visibility predicate. A null anchor can page among nulls; backward paging returns the rows nearest the anchor, in display order.
- Reset the real list cursor when changing the display order. A completed-only list with no visible completed state IDs does not issue an unfiltered SDK query.
- No migration or index change. Phase 1 provides the tenant completion-time index.

## Phase 2 handoff

Completed, ungrouped, newest first: `/issues?status=completed&order=completed&group=none`. The status view resolves current workflow state IDs by category, rather than assuming a state named Done. The card keeps the completed-only fallback until this order lands.

## Verification

- 6 focused API tests passed (exit 0): ordering, null/tie conditions, real repository list wiring with synthetic persistence, denied cursor scope and reverse order.
- 4 isolated web/contract tests passed (exit 0; eight other cases outside the filter). Covers the display menu, cursor reset, URL decoding and empty completed-state safety.
- 2 PostgreSQL-compatible fixture tests passed (exit 0) across tied dates and null boundaries in both directions.
- Full native package runs, generated Prisma typechecking and staging verification were not run; terminal Git could not read the private workspace repository. The PostgreSQL fixture exercises the comparator separately from the real Prisma client.
