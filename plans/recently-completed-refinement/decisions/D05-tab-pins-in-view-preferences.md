# Tab pins in view preferences

## Context

The owner wants the tabs customisable like the status filter header, with a provisioned default, without building preferences now. `views.personal` already stores pinned, favourite and default views per resource and user, with refs `system:<id>` or `saved:<id>`.

## Decision

Resource `home.completed`. Refs: `system:for-you`, `system:mine`, `system:everyone`, `system:projects`, `system:team-<teamId>`. `pinnedViewRefs` orders the visible tabs; `defaultViewRef` is the tab Home opens on. With no stored value the D04 default applies. The last chosen tab stays in the URL (`?completed=`). Reads and writes use the existing `/api/view-preferences/home.completed` route.

## Rationale

No second preference system; the view selector pattern already exists.

## Consequences

A stored ref for a tab the viewer can no longer pick is skipped.
