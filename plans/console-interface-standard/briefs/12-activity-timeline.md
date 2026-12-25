# One activity timeline for Projects records

Issue: PROJ-864 · Plan: Console interface standard in Projects, Phase 12 · Report: `reports/12-activity-timeline.md`

## Objective

Issues, projects, goals, plans, runs, customers and the workspace Activity page show history in the timeline Invoice and Console use.

## Check first

There are at least four designs now: `issues/[issueRef]/_components/issue-activity`, `features/collaboration/components/activity-feed.tsx`, `features/projects/activity/project-activity-union-view.tsx` and `features/delivery/components/activity-timeline.tsx`. List the event kinds each one draws.

## Requirements

Requires Phase 2.

1. Copy Shared UI `activity/` to `src/components/ui/activity/`.
2. Write one mapper, `src/features/activity/to-activity-entry.ts`, from a Projects activity event to the timeline's entry. Every event kind the four designs draw has a sentence. An unknown kind gives a neutral sentence with the actor and time, never raw JSON or an ID.
3. Entries are grouped by day in the viewer's time zone. An actor is a person, an agent (with its harness mark and, where known, who launched it) or the system.
4. Field changes show old and new values by name. Long text shows that it changed, with a way to expand it.
5. Filters: All, Comments, Changes, Agents; and actor. They run in the API with paging. Reuse the endpoints that exist.
6. Comments stay where they are written and edited today. In the timeline a comment is an entry that opens it.
7. The compact form is used for the recent activity card on overviews.
8. Delete the replaced components. The run execution timeline (`features/delivery/components/timeline/`) is a different thing, showing steps and durations; leave it.

## Out of scope

Recording new events, audit logs, notification text.

## Verification

- A mapper test over every event kind in the SDK's list, which fails when a kind has no sentence
- Private comments and client-hidden events do not appear to people who cannot read them, in entries or counts
- Screenshots of an issue, project, run and the Activity page, light and dark, desktop and phone
