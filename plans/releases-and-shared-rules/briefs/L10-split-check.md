# L10: split readiness as a check

**Trigger:** split Stage 2 begins. D19 (I38). Builds on the Phase 17 report. Text: `guidance/later.md` § L10.

## Do

`eight76 release split-check <unit>` runs the Phase 17 checks for one unit (deep imports and undeclared edges with
`npx dependency-cruiser` in a scratch copy, `link:`/`file:` dependencies, env var names, owned Prisma schema, cross-unit
test imports) and records a Verification (`split-readiness`) on the unit's Software entity with the blocker list.
The unit page shows the latest result in a collapsible card, hidden for units already in their own repository.

## Tests

Fixture monorepo with one deep import and one undeclared dependency.
