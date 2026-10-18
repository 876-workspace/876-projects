# Plan Workspace

Plans describe intended work. Docs describe the software as it exists. Delivery
records what happened. These domains keep separate content identities and
persistence. Plans never publish through Docs or appear in Docs navigation or
search.

## Persistence and history

The Plans module owns `Plan`, immutable `PlanRevision`, and `PlanAssociation`.
A revision stores one complete Markdown or RichDoc body, authorship, status,
summary, source reference, and a unique number within its Plan. It has no Docs
sections, publications, or merge lifecycle. Plan exports and artifact pins use
the Plans module. Shared rendering and diff functions remain pure.

Associations validate tenant and Project ownership. Runs pin a Plan and a
revision; Tasks pin a Plan; Run adoption records preserve immutable history.
Database constraints enforce that a pinned revision belongs to its Plan.
Software Entities may describe the intended scope without turning the Plan into
software documentation. Plan and Docs persistence never reference each other.

## Extraction and canonical API

Extraction retains Wiki/native Docs Plan and revision IDs. Existing pins keep
their values. Wiki Plan metadata supplies the original Plan kind, status and
summary when present. Source Plans and specifications without richer metadata
are normalized to project Plans during extraction.

Run and Task APIs, MCP, SDK and persistence use `planId` exclusively. There are
no deprecated field aliases or fallback reads.

Plans live at `/projects/:projectId/plans/:planId`. Old Wiki, Software and
Plan-backed Docs URLs have no compatibility routes. Plans search includes
revision text and is independent of software Docs search.

The one-way migration verifies revision bodies and pins before removing the
superseded representations. The terminal schema removes Wiki persistence and
Plan lifecycle fields from Docs. There is no deferred compatibility release,
archive product, dual storage, or runtime extraction path. Applied migration
history remains immutable; subsequent schema changes use forward migrations.
