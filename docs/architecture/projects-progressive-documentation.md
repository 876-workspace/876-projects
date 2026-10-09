# Progressive documentation for Projects work

Projects Wiki owns durable project documentation. Specifications, architecture
notes, decisions and runbooks remain useful after the Issue or Run that created
them completes. Issue descriptions define work; execution reports record what
happened; neither replaces the maintained document.

## Linking and discovery

A Wiki page belongs to one Project and can reference an Issue and an
implementation Run. Agents can create and revise documents through
`wiki_page_create` and `wiki_page_update`. Search bounded metadata with
`wiki_pages_list`, then read a selected page with `wiki_page_get`. Reuse an existing document when its
subject already exists. Use `implementation_plan_upsert` for the Issue's
canonical execution plan, which has its own revision and Run-pinning semantics.

`wiki.summaries` lists bounded metadata with optional `issueId` and
`implementationRunId` filters. It omits document bodies and revision histories,
uses item-ID cursor pagination, and excludes deleted pages. Tenant and Project
constraints apply to every read. Filters combine when both are supplied.
The metadata endpoint is `/wiki/-/summaries`, so an existing Wiki page with the
slug `summaries` remains reachable through its normal page URL.

The Issue Overview shows documents linked to that Issue across its Runs. The
Run Plan view shows documents linked to that Run alongside the canonical plan.
Both use the same document reader. The initial metadata is server-rendered;
opening a document fetches its current body through the authenticated app BFF.
Further pages load on demand. A link opens the full Wiki page and revision
history. Document discovery requires `projects.view`, independently of
`delivery.view`.

## Revision authorship

Every content edit appends a Wiki revision. A revision records either its human
author or its AgentExecution. Execution authors must resolve in the same tenant
and Project, and in the linked Run when present. The existing execution record
owns harness, exact model identifier and reasoning effort; Wiki does not copy or
guess these values. Historical missing authors remain unknown. Restoring an old
revision creates a new revision attributed to the restoring author.

Completing an Issue or Run does not delete its documents. Subsequent work can
revise the same durable page and retain the earlier revisions. Temporary
`docs/delivery/**` files remain review projections and are removed before merge
to main; they are not the documentation store.

## Current boundary

These links establish Issue/Run-level discovery, not a complete Software Catalog
or Phase Docs workspace. Future Software Entity and Project Phase projections
should reuse Wiki and these bounded reads rather than create another document
store. Canonical Run plans and sequenced execution reports keep their existing
owners and lifecycle rules.
