# Real transition times and In review when a pull request opens

Issue: PROJ-323
Repository: /root/wt/close-on-merge (branch fix/close-issues-on-merge). Edit only there. Do not commit.
Runs after Phase 1 on the same branch: read `plans/close-issues-on-merge/reports/01-close-out-on-merge.md`
and the Phase 1 changes in `cli/src/run-finalize.ts` and `apps/api/src/modules/delivery/delivery.run-finalize.ts` first.
Write your report to `plans/close-issues-on-merge/reports/04-real-transition-times-and-review-on-pr-open.md`.

## Objective

Issue and Goal history matches when the work really happened, so the statistics and insights work
(PROJ-302, flow metrics from Issue history, decision D15 in `raheemja/876-projects` `plans/projects-insights/`)
shows correct "in review now", "finished when", throughput and cycle time.

## Current code

- `advanceForDelivery` / `advanceForDeliverySafely` (`apps/api/src/modules/issues/issues.service.ts`, about
  lines 2351 and 2543) move an Issue forward and stamp `startedAt`, `completedAt` and the `status-changed`
  `IssueEvent` with the current time. `issueLifecycle` (about line 809) derives the timestamps.
- Issue update (`issues.service.ts` about lines 1445 to 1774) sets `completedAt` from the lifecycle at now.
- The move to `in-review` on PR open happens only from the GitHub webhook, which never fires (no repository
  is connected).
- Goal completion in `delivery.status-cascade.ts` stamps the Goal at now.

## Requirements

1. `advanceForDelivery` takes an optional `occurredAt` (Unix seconds). It is used for `startedAt`,
   `completedAt`, `canceledAt` as applicable and for the `IssueEvent` time. Reject a future time and clamp a
   time before the Issue's `createdAt` to `createdAt`. Without it, behaviour is unchanged.
2. Finalize passes the PR's `mergedAt` as `occurredAt` when moving Issues to Done. The Goal's completion time
   is the latest `completedAt` of its member Issues, not now.
3. In review on PR open. `eight76 run finalize --pr <url>` on a PR whose `gh` state is `OPEN` moves the same
   Issue set as Phase 1 (Run Issue, phase Issues, keys named in the PR) forward to `in-review` with the PR's
   `createdAt` as `occurredAt`. It does not complete the Run, remove worktrees or end sessions in that case,
   and prints that it recorded the review. A `CLOSED` unmerged PR changes nothing and says so.
4. Backfill path. `projects_write resource issue action update` accepts an optional `statusChangedAt`
   (Unix seconds or ISO-8601) with a `status` change, applied as in Requirement 1. Document it in the action's
   input description. It is how an orchestrator records a close that happened earlier.
5. Goal status. `projects_write resource goal action update` accepts `status` (`open`, `completed`,
   `canceled`) with an optional `statusChangedAt`. Refuse `completed` while any member Issue is open. The
   cascade sets a Goal to `canceled`, not `completed`, when every member Issue is Canceled, and to
   `completed` when all are closed and at least one is Done. Add a one-off reconcile, run by finalize and by
   `eight76 plans reconcile --apply`, that applies the cascade to every open Goal whose Issues are all closed.
6. Rule text: in `sdk/src/guidance/seed.ts` `projects/delivery-lifecycle` and its `.agents/rules/projects/`
   copy, add that the orchestrator runs `eight76 run finalize --pr <url>` right after opening the PR (moves
   Issues to In review) and again right after merging (moves them to Done at the merge time), and that a
   late manual close passes `statusChangedAt` with the real time; a Goal is closed with `goal update status`.

## Constraints

No version fields, no compatibility aliases. Forward-only moves; Canceled Issues untouched.

## Verification

Vitest for the touched issues, delivery and CLI finalize tests, with new tests for: `occurredAt` stamps
`completedAt` and the event; future time rejected; time before creation clamped; Goal completion time is the
latest member time; open PR moves Issues to In review only; `statusChangedAt` on issue update; Goal status update refused while an Issue is open; all-Canceled Goal cascades to canceled.
`pnpm --dir cli typecheck`, `pnpm --dir sdk typecheck`, API typecheck.

## Deliverables

Code and tests on the branch and the report.
