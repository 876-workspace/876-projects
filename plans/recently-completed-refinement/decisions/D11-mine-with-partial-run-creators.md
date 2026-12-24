# Mine with partial Run creators

## Context

Mine today is only issues assigned to the viewer. Work an agent closed on an unassigned issue for that person is missing. `Run.createdByUserId` is set on 61 of 169 recent Runs.

## Decision

Mine is: `assignee_user_id = viewer` OR closing person = viewer OR closing execution's Run `created_by_user_id = viewer`. Apply it after the closing event and execution are joined, not in the first eligibility filter. Missing Run creators are a data gap, not a reason to drop the clause.

## Consequences

Making Run creators reliable is a follow-up Issue.
