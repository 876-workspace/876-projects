# The layer's @876/ui and @876/core imports are vendored into Projects

## Context

Console's layer imports `@876/ui/icons`, `@876/core/utils` (`cn`), `@876/ui/phone-list`, `@876/ui/views/record-collection-navigation`, `@876/ui/tab-bar` and `@876/ui/lib/list-view`. Projects already keeps a copy of part of `@876/ui` in `src/components/ui/` (including `icons.ts` and `lib/`), and has `cn` in `src/lib/utils.ts`. It has no `phone-list`, `views` or `tab-bar` copy.

## Decision

- Phase 1 copies the missing modules into `src/components/ui/phone-list/`, `src/components/ui/views/record-collection-navigation.tsx` (and what it imports), and `src/components/ui/tab-bar/`, and records them in `SOURCE.md`.
- Copied layer files import them as `@/components/ui/...` and `cn` from `@/lib/utils`. These import rewrites are the only allowed edits inside copied files, and they are listed in `SOURCE.md`.
- Where Projects already has its own version (for example `src/design-system/data/use-phone-list-pages.ts`), the vendored module replaces it and the old file is deleted in the phase that moves its callers.

## Rationale

Projects imports no 876 monorepo packages (D01); vendoring is how it already gets `@876/ui` code.

## Alternatives considered

A Projects path alias that maps `@876/ui/*` to `src/components/ui/*`, so copied files need no edits. Kept as an option for the worker if the alias works with Next, Vitest and TypeScript without touching existing imports; if used, `SOURCE.md` says so instead of listing rewrites.

## Consequences

Icons must exist in Projects' `icons.ts` for every icon the layer uses; Phase 1 adds any that are missing.
