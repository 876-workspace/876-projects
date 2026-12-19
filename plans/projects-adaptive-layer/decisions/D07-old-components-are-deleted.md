# Old Projects shell and list components are deleted, not wrapped

## Context

The repository rule before launch: no backward compatibility, adapters, deprecated aliases or re-exports.

## Decision

When the last caller of an old component moves to the adaptive layer, the old component and its tests are deleted in the same phase. This covers `ResourceToolbar`, `FloatingActions`, `PhoneTitleBar`, `ListDetailShell` where replaced, `src/components/shell/mobile-dock.tsx`, `src/components/shell/bottom-sheet.tsx`, `use-phone-list-pages.ts` in `design-system/data/`, and `useIsMobile`. No component is rebuilt as a wrapper around an adaptive one.

## Consequences

Phase 6 ends with a search that finds none of these names outside tests that assert their absence, and with the boundary lint rule.
