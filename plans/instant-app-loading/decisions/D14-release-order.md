# Release order

## Context

The first version released everything in Projects together after seven phases. The access checks turned out to cost several seconds on every page, and fixing them needs no new interface.

## Decision

Release in four steps, each useful alone:

1. Server time: Phases 1, 19, 20 and 3.
2. Projects interface: Phases 2, 4, 5, 6 and 7.
3. Console and Invoice interface: Phases 8 to 15.
4. Tests and guide: Phases 16 to 18, with each app's journeys run before that app's release.

## Rationale

Shorter checks help all three apps at once and make every later comparison fair. Skeletons shown first would hide the delay, not remove it.

## Alternatives considered

- Interface first: visible sooner in Projects, but pages would still take seconds to fill.
- One release at the end: fewer deployments, with nothing felt for a week or more.

## Consequences

One or two more deployments than a single release. Phase numbers no longer show the order; the runbook does.
