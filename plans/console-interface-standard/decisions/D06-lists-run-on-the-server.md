# Lists run on the server

## Context

Some lists load one page and then filter or sort it in the browser or the page component. Initiatives calls `loaded.filter(matchesFilters)` after paging. Runs filters and sorts the sessions it has loaded in `runs-workspace.tsx`. Issues removes sub-issues after loading. Pages come up short, and matching records on later pages do not appear.

## Decision

The Projects API applies the view, filter, search, sort and paging. The web app sends a view reference, never a view's definition. The API reads the saved view under the caller's identity and applies the caller's own access.

Every list endpoint accepts `view`, `filter`, `sort`, `q`, `limit`, `starting_after` and `ending_before`, and offers `/counts` and `/view-fields`. A filter that does not decode or names an unknown field returns 400. The list is never returned unfiltered.

Project, team and customer scope is applied outside the filter, so no filter can widen it.

## Consequences

"Show sub-issues" becomes the `parent` condition. Each scoped list needs a test that a filter cannot reach another project's records.
