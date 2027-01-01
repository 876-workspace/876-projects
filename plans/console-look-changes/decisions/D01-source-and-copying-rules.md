# Source and copying rules

## Context

Projects keeps its own copy of Console's components and takes no private package. This repository is public, the source is not.

## Decision

The source is 876-workspace/876 at the newest commit of `main` on the day the phase starts, written down in `src/design-system/adaptive/SOURCE.md`. The rules of `plans/console-interface-standard/decisions/D02-console-source-and-copying.md` still hold. Only styles and generic components are copied: never names of customers, internal addresses, or screens for staff.

If the source cannot be read, build from the Brief, which holds the values, and say so at the top of the pull request.

## Rationale

The Briefs are enough for the look. The source settles details.

## Consequences

Later changes of Console need their own plan.
