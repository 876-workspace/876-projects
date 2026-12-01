# Projects keeps its own copy of the design system

## Context

Console's DESIGN.md says a later plan will promote its tokens into a shared package. Projects is a separate repository and can't import `apps/console` source.

## Decision

Projects gets a file-for-file copy in `src/design-system/`, with the same folders, module names and exports as Console. Imports of 876 monorepo packages are mapped to Projects' local equivalents. Console stays the source; a future change to Console's design system is copied over by hand or by a later shared package.

## Rationale

Keeping the same paths and names makes a later diff or sync with Console mechanical.

## Alternatives considered

Publishing a shared `@876/design-system` package first. Rejected for this delivery: it is a separate cross-repository change and the owner asked for a copy.

## Consequences

The two copies can drift. `theme-tokens.test.ts` keeps `tokens.css` and `tokens.json` in step within Projects.
