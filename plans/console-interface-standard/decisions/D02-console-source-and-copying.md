# Console source commit and copying rules

## Context

The adaptive layer was copied from Console commit `e846551a3` (2026-12-15). Console has changed 110 design-system files since. Projects keeps its own copy and takes no private package (plan `projects-adaptive-layer`, D01).

## Decision

Every phase copies from 876-workspace/876 commit `d270cc5ed4d30469d9dea78b48726002ac75127b`. Copied files keep Console's file names, exports and props. `src/design-system/adaptive/SOURCE.md` records the new commit, each copied path and each intended difference.

Imports are rewritten as follows:

| Console import | Projects import |
| --- | --- |
| `@876/core/utils` | `@/lib/utils` |
| `@876/ui/<path>` | `@/components/ui/<path>` |
| `@876/views` | `@876/projects/views` |
| `@876/personalization/saved-views`, `/views` | `@876/projects/list-views`, `@876/projects/preferences` |
| `@876/personalization/react` | `@/lib/views/saved-view-hooks` |

Projects' own improvements stay: connection recovery, the phone safe-area rules for installed apps, the usage ring and timer space, held rows and text scaling. When Console and Projects both changed a file, keep both changes.

## Rationale

One pinned commit makes the review a comparison, not an opinion.

## Consequences

Console changes after this commit need their own sync Issue.
