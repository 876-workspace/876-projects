# The copy is pinned to a Console commit and every sync is recorded

## Context

Two copies drift unless someone can see what changed in the source since the last copy. Projects' current design system already differs from Console's in tokens, phone styles and about 51 data files, with no record of where it forked.

## Decision

- Phase 1 copies from 876-workspace/876 commit `e846551a3` and writes `src/design-system/adaptive/SOURCE.md` with the source repository, path and commit, plus a table of every file that intentionally differs from Console and why.
- Copied files keep Console's file names, exports and props. Projects-specific differences live in clearly named files (for example `projects-top-bars.ts`), not as edits scattered through copied files.
- A later sync diffs Console's `adaptive/` and `theme/adaptive.css` between the recorded commit and the new one, applies that diff, and updates `SOURCE.md`. Each sync is its own Issue.

## Rationale

This keeps a redesign in Console copyable into Projects as a patch.

## Alternatives considered

- A script that copies the folder and overwrites: loses Projects-specific changes.
- No record: repeats the current drift.

## Consequences

Phase 1 also writes the first entries for files Projects must change (imports of vendored modules, D05).
