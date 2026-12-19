# My Work UI waits for the adaptive layer

## Context

Owner, 2026-12-15: Console is getting an adaptive component layer (CON-147, open PRs #1733 to #1739). Invoice adopts it next (INV-548). Projects shares the design system. Building My Work screens before then means rebuilding them.

## Decision

- **The order** (updated by D02 of the Projects adaptive layer plan):
  1. Console (CON-147)
  2. Projects adoption of the adaptive layer (PROJ-902)
  3. The My Work UI phases (1, 4, 5, 6, 7, 8 and 9)
- **Invoice** (INV-548) adopts the layer independently; changes it makes reach Projects through a later sync.
- **What can start earlier**: the API-only phases (2, aggregate; 3, Inbox states) do not depend on the adaptive layer.
- **Where the order lives**: Issue dependencies in 876 Projects and the Initiative "Adaptive design system rollout".
- **What the UI phases build on**: the adaptive components (environment detection, overlays, action descriptors, page header, phone shell, resource lists, record pages). They never use one-off phone markup. D15 is applied through those components.

## Consequences

Briefs 01 and 04 to 09 name the adaptive components they build on (their "Adaptive components" sections, added by Phase 6 of the Projects adaptive layer plan).
