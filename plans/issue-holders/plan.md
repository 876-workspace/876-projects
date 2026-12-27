# In progress as the only sign that an Issue is taken

Base: `main`
Plan Issue: PROJ-1508. PROJ-252 is partly covered.

## Summary

Setting an Issue In progress makes the session its holder. A second session is refused with the name of the holder. The hold ends with the session, or when the Issue leaves In progress. People no longer see the word claim.

## Current evidence

| Area | Today | Where |
| --- | --- | --- |
| Hold | `IssueClaim`: session, person, machine, branch, earlier state | `apps/api/prisma/schema/issue-claim.prisma` |
| Who makes one | A session that starts with an Issue, and a launch. Not a status change | `claimIssue` in `apps/api/src/modules/issue-claims/issue-claim.service.ts` |
| Refusals | All off on the live API since 2026-12-21 | `ISSUE_CLAIMS_ENFORCEMENT`, `issue-claim.enforcement.ts` |
| End | The session ends, or 15 minutes without a sign of life. A Done Issue can stay held for days | `releaseLapsed` |

## Decisions

- The record stays. Only its name for people, its triggers and its refusals change. It is the one place with locks, so exactly one of two sessions wins.
- A refusal because of overlapping paths stays behind the switch. The owner turned it off, and this plan is about Issues.
- A person who sets In progress makes no hold, because a hold belongs to a session. The assignee shows who the person is.

## Phases

| Phase | Name | Issue | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Holder set by the In progress status | PROJ-1508 | none | briefs/01-holder-set-by-the-in-progress-status.md |
| 1a | Lock order of a held Issue | PROJ-1508 | 1 | briefs/01a-lock-order-of-a-held-issue.md |
| 1b | Lock order of a bulk status change | PROJ-1508 | 1a | briefs/01b-lock-order-of-a-bulk-status-change.md |
| 2 | Holder in place of claim in shown text | PROJ-1508 | 1 | briefs/02-holder-in-place-of-claim-in-shown-text.md |

## Verification

On a real PostgreSQL: two sessions set one Issue In progress at the same moment, and one wins. The release waits for the owner.
