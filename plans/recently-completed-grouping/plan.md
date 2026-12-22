# Recently completed grouping

Project: PROJ
Issue: PROJ-1149

## Summary

The Home Recently completed card lists the same model and project more than once, and its rows are not limited to the 24 hours the count line covers. The feed is rebuilt from one set of closes: everything closed in the last 24 hours, with one row per closer, model, harness and project. A completed issue also keeps its completion time when it moves to another completed state.

## Findings

- `rollUpClosedIssues` joins a close only to the row directly before it. On 2026-12-22, CRM closes at 02:35:13 to 02:35:20 and at 02:34:59 to 02:35:10 UTC were split by two Invoice closes at 02:35:11 and 02:35:12, which produced rows of 9 and 11 issues.
- `readClosedFeed` builds rows from the newest 200 closes with no time limit and counts from a separate 24-hour query.
- The 15 Projects closes the owner asked about are real: one `closed` event per issue between 01:23:49 and 01:24:02 UTC, equal to `completed_at`. No stored completion was repeated.
- `issueLifecycle` returns a new `completedAt` for any move into a completed state, including from another completed state, and `issues.service.ts` writes a second `closed` event for that move.
- The card already replaces its whole snapshot on refresh. It never appends rows.

## Phases

### Phase 1

Rebuild the feed rows, keep completion times, and add regression tests (Brief 01). Issue PROJ-1149.

## Verification

Scoped API and web tests, API and web typechecks, the feed SQL run read-only against production data, then a check of the deployed card.
