# Contributors, team and models

Extends the feed plan's D06 (who closed it).

## Context

The owner wants grouped avatars for the team towards the end, and the model kept. Showing a whole team's faces would suggest everyone did the work.

## Decision

| Concept | Source | Shown on Home |
| --- | --- | --- |
| Completed by | Closing event (D09 for run-finalize) | Face, or model |
| Contributors | Closer person, plus the Run creator of the closing execution when recorded | Up to three faces, then "+N" |
| Team | Issue's team | Team name; team mark when there are no faces |
| Model | Launch provenance, then runtime (unchanged) | Logo and name |
| Harness | Execution | Not shown |

- One model: logo and name. Several: first model and "+{n-1}".
- Two models with the same logo show the logo once.
- Several teams in one rollup: "{n} teams".
- Faces resolve in one member-directory read for the whole feed, replacing one identity call per person.

## Rationale

Faces mean people who had a part in the work.

## Consequences

The row contract carries an `attribution` object instead of a single `actor`.
