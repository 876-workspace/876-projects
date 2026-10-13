# Plan Workspace

Plans describe intent and possible approaches. Project Phases group a meaningful
outcome across work. Issues schedule concrete changes. Runs record one attempt
at an Issue; Implementation Steps remain local to that Run. None implies approval
or permission to execute another.

Wiki owns all Plan content, revisions and authorship. Generic plans use the
`plan` Wiki kind and a small page-keyed metadata record. Canonical Issue plans
retain `implementation-plan`, their existing writer, revision semantics and Run
pins. The Plans projection reads both kinds; it never downgrades canonical plans.

Document associations belong to the page, with tenant and Project scope and a
unique target/relation key. New links validate ownership. Deleted pages are
excluded; deleted targets retain historical links but cannot receive new links.
Legacy Issue/Run columns stay readable and are bridged into associations. Remove
that bridge only after historical backfill and all external writers migrate.
Run plan page/revision columns remain permanently authoritative for exact pins.

## Reconciliation with Phase Workspace

The live PROJ-489 epic and PROJ-490–503 children were inspected on 2026-10-09.
They remain the multi-issue work: vocabulary (490), Steps (491), software relationships
(492), Phase structure (493), bounded read model (494), Work (495), mobile/desktop
(496–497), Delivery/Docs (498), Phase context (499), tracking (500), artifacts
(501), portable guidance (502), and conformance/dogfood (503). Several contracts
and guides have already landed despite their tracker statuses being todo.
This extension builds on Wiki/Docs discovery (498), vocabulary (490), and portable
guidance (502); it does not introduce a competing Phase or replace the other work.

The current repository has no Software Entity persistence owner. Association
contracts reserve that target type, but writes must reject it until the catalog
provides a tenant/Project ownership resolver. Accepting arbitrary IDs would create
unverifiable links. No substitute Software Catalog is introduced here.

Presentation follows explicit user instructions, repository/harness/organization
rules, existing project conventions, linked Plans/docs, optional Projects
guidance, then generic defaults. Capability discovery reports implemented facts;
HTML artifacts and the final rich editor belong to later work. Projects outages
are observability degradation and never normal coding gates.
