# Recently completed card

## Summary

Use closed issues instead of finished execution reports on Home. Scope controls update the URL and refresh only the card. The Agents card continues to use its existing session flow.

## Changes

- Closed-issue count and five-row preview, accessible group disclosure, issue links, and resolved person/model/harness marks.
- Scope chips keep the prior rows visible during loading and failure. Back and Forward restore the selected scope, and aborted responses cannot overwrite newer selections.
- Same-origin feed route requires dashboard access, the Issues module and issue read permission. It uses verified organization and user context and returns only the scoped feed, with private no-store headers.
- Remove the obsolete Home recent-work projection, execution feed call, and SDK request flag once the card has switched. The resolver is reused by the closed-issue actor path.
- See all uses the completed-status filter. Phase 3 supplies the stable `order=completed` URL.

## Verification

- 4 card and 3 route tests passed in isolated fixtures (exit 0); tests exercise the actual components and handler against synthetic UI/transport collaborators. 8 isolated Home service tests also passed (exit 0).
- Native web/API/SDK package suites and a signed-in mobile screenshot were not run because the authenticated terminal checkout was unavailable. At 390 px, row markup uses a shrinking central column with a two-line title clamp and a compact relative-time column; chips and metadata wrap rather than introducing horizontal scrolling. This is markup inspection, not a screenshot or rendered width measurement.

## Known limitations

The card refresh sends only the scoped feed to the browser, but internally uses the existing Home dashboard read. Phase 1 must land first. This draft stacks on its branch; retarget it to the plan branch after that merge.
