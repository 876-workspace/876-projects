# My Work and Inbox overhaul

Project: PROJ
Issue: PROJ-873
Goal: My Work and Inbox as one personal workspace

## Summary

My Work becomes the one personal workspace in 876 Projects. It shows what needs me, what I am doing, what my agents are doing for me, and what got done. The Inbox moves inside it. Home stays the organization-wide view. Live View stays the place to watch agents run. A Team Work surface for admins and supervisors is planned here and built later, after Teams and roles.

Owner request, 2026-12-15, from phone screenshots of My Work and Inbox and a merged draft written with ChatGPT and Claude (`merged-draft-input.md` in this folder, kept unchanged as input). The owner's direction: the draft's recommended baseline is what we build now. Every extra idea is kept as a later Issue, so none is lost. Duet (cloud Claude) implements from this branch later. No implementation starts in this session.

## What exists today (verified 2026-12-15 on `origin/main` `8b3cb440a`)

The merged draft could not read the source. These facts replace its `[UNVERIFIED]` items.

- **Source of truth.** `raheemja/876-projects` is the working repository. `876-workspace/876-projects` is a mirror that Codex reads; it is pushed after merges. A normal web search on 2026-12-15 did not find either repository. An outside reviewer without the GitHub connector will probably not be able to read the code.
- **My Work page**: `src/app/(app)/my-work/page.tsx`. It renders a headline (`MyWorkHeadline`: Assigned, In progress, Overdue, Agents working), `NextIssuesTile` ("Unblocks the most work"), and sections in `src/features/projects/components/my-work-sections.tsx` (401 lines): Assigned to me, My teams' Issues, Assigned Goals, My agents' work, Upcoming events, Reminders. Every section renders even when it is empty or turned off.
- **My Work data**: one aggregate call, `projects.myWork.retrieve(orgId, userId)` (`sdk/src/resources/my-work.ts`, `myWorkSchema` in `sdk/src/types.ts`). The API route is `GET /my-work` in `apps/api/src/modules/calendar/calendar.routes.ts:105`, served by `calendar.service.ts` (`toMyWorkIssue` around line 1208). Agent work is found through Runs (`plans/projects-insights` Decision D04).
- **Inbox page**: `src/app/(app)/inbox/page.tsx`. It lists **captures** only (`Capture` model, `apps/api/prisma/schema/capture.prisma`: status `inbox|promoted|discarded`). The title is a view dropdown (`ViewHeading`). It is reached from More on the phone.
- **Notifications**: a separate page, `src/app/(app)/notifications/page.tsx`. The `Notification` model (`apps/api/prisma/schema/workflow-automation.prisma:105`) has `kind`, `title`, `subjectType`, `subjectId`, `readAt` and `dedupeKey`. It has no archive, snooze, actor, reason or grouping. Routes: `GET /notifications` and `POST /notifications/:id/read` (`apps/api/src/modules/automation/automation.routes.ts:54,63`). Kinds (`NOTIFICATION_KINDS`, `sdk/src/types.ts:4480`): mention, client-grant-invite, code.review-requested, code.changes-requested, code.checks-failed, code.merged, code.integration-disconnected, update_reminder, github_sync_conflict, automation, triage, daily_review. There are no agent or execution kinds. Per-kind preferences exist (`NotificationPreference.disabledKinds`).
- **Other inbox-like lists already in the app.** Today a person has to visit five places to see what needs them:
  - the decision inbox (`src/features/projects/decisions/decision-inbox-view.tsx`, `delivery.decision-inbox.ts`)
  - team triage (`src/features/triage/components/triage-inbox.tsx`)
  - the customer requests inbox (`src/features/customers/customers/requests-inbox-view.tsx`)
  - captures
  - notifications
- **Custom dashboards exist.** The insights plan, Phase 14 (`plans/projects-insights/reports/14-custom-dashboards.md`), added personal dashboards built from an insight catalog of 17 insights. A dashboard is a `SavedView` with `subjectType = 'dashboard'` (`sdk/src/dashboards.ts`, `src/features/insights/**`, `/dashboards`). Home can show a chosen dashboard. There is no drag and drop.
- **Statistics layer**: metric registry and batch query (`apps/api/src/modules/statistics/`, `@876/projects/metrics`). It includes `issues-overdue`, `issues-due-soon`, `issues-completed` and `executions-running`.

## Landscape: what other tools put in My Work and Inbox

The owner asked for a full survey. This is the reference list behind the Decisions and the later Issues. Facts about other products come from public documentation as of mid-2026 and from the merged draft. Spot-check anything that carries weight before quoting it outside this plan.

| Product | Inbox | My Work | What we take |
| --- | --- | --- | --- |
| Linear | One personal Inbox: assignments, mentions, comments on subscribed issues, status changes, reviews. Read, snooze and delete. Keyboard triage. Filters by type. "Catch up" summaries | "My Issues" with Assigned, Created and Subscribed tabs, plus "Activity". Saved views. Cycles show the current sprint | Inbox actions (done, snooze, unsubscribe), Assigned/Created/Subscribed as Issue filters, keyboard triage |
| Jira | Notifications drawer (direct and watching), read and unread | "Your work": Worked on, Viewed, Assigned to me, Starred, Boards | "Recently worked on" in Activity. Starred items, as Following |
| GitHub | Notifications inbox: reasons (review requested, mention, assign, CI), Done, saved, custom filters, group by repository | Dashboard of your PRs, your issues and review requests | Notification **reason** on every item. Done separate from read. Saved filters |
| Asana | Inbox with Activity, Bookmarks, Archive and per-sender filters | "My Tasks" with Recently assigned, Today, Upcoming, Later. Rules | Today/Upcoming/Later buckets → our Today view, later a pinned focus list |
| ClickUp | Inbox (Important, Other, Later, Cleared), assigned comments, reminders | Home with My Work (Today, Overdue, Next, Unscheduled), agenda, widget cards that can be rearranged | Widget layout a person can rearrange → Decision D09 |
| Height / Plane / Huly | Plane has a personal Inbox with snooze and archive, and a Profile "Your work" page with assigned, created and subscribed lists plus activity charts. Huly has an Inbox and a Planner (time blocking) | Plane and Huly are open source (AGPL/EPL). Huly's Planner drags issues onto a day calendar | Profile activity and charts → Activity view. Planner kept as a later Issue |
| OpenProject / Leantime | OpenProject: notification center with reasons and date alerts. Leantime: "My Work" dashboard with widgets, to-dos and a timer | Leantime puts personal widgets on My Work, aimed at neurodivergent focus | Date alerts as an Inbox reason. Focus widget idea |
| Sunsama / Motion / Akiflow | Pull tasks from many sources into one daily plan | Daily planning ritual, time blocking, "shutdown" review | Later Issue: daily plan and review. Daily review already exists as a notification kind |
| AI task and agent managers (Devin, Cursor background agents, OpenHands, Vibe Kanban, Claude Squad, Plandex, Taskmaster, Backlog.md, Sweep) | Agent runs that need a person (approval, input, failure) are pushed to the person. Completion is shown in a review list | Kanban of agent tasks: To do, Running, Review, Done. Each task links to its diff and report. Several agents run side by side | Agents tie to the delegating person. Only human-action states notify (D04). "Review" bucket for finished agent work (D08). Vibe Kanban's review-first board → the Delegated section |
| Superhuman / HEY (email) | Split inbox, Done = archive, reminders, "Screener", digest | none | Done ≠ read (D05). Optional daily digest later |

What the open-source code can give us (licences allow reading; never copy code without checking the licence. Projects is AGPL-3.0-only):

- Plane (AGPL-3.0): inbox data model (read, archived, snoozed_till, entity, sender) and the profile "your work" queries.
- Huly (EPL-2.0): planner drag-to-day interactions.
- Vibe Kanban (Apache-2.0): agent task states and the review-before-merge flow.
- OpenProject (GPL-3.0): notification reasons and date alerts as reasons.

We take the ideas, not the code.

## Decisions

- D01 My Work holds four views: Today, Inbox, Issues and Activity.
- D02 The view switcher is the page title on the phone and tabs on desktop.
- D03 Inbox sources stay separate records behind one list.
- D04 The Inbox gets only agent changes that need a person.
- D05 Reading an Inbox item does not resolve it.
- D06 Today is computed from existing data in this delivery.
- D07 Agent state comes from Runs and the Live View presence rules.
- D08 Agent actions from My Work are requests and Projects approvals only.
- D09 My Work layout is a personal saved view of sections and insights.
- D10 Team and organization work visibility comes after Teams and roles.
- D11 Home and My Work share section components with a scope.
- D12 The separate Inbox and Notifications pages are removed.
- D13 Events and reminders come through a provider and hide when not configured.
- D14 Every extra idea from the merged draft becomes a later Issue.
- D15 Design direction for My Work and Inbox.
- D16 My Work UI waits for the adaptive layer.

## Phases

| Phase | Name | Issue | Brief | Starts after |
| --- | --- | --- | --- | --- |
| 1 | Condensed My Work layout | PROJ-874 | 01 | PROJ-902 (adaptive layer in Projects, D16) |
| 2 | My Work aggregate with Today sections | PROJ-875 | 02 | none (parallel with 1) |
| 3 | Inbox item states, reasons and agent kinds | PROJ-876 | 03 | none (parallel with 1, 2) |
| 4 | My Work views and the Today view | PROJ-877 | 04 | 1, 2 |
| 5 | Inbox view inside My Work | PROJ-878 | 05 | 3, 4 |
| 6 | Issues and Activity views | PROJ-879 | 06 | 4 |
| 7 | Personal My Work layout | PROJ-880 | 07 | 4, 5, 6 |
| 8 | Agent requests, approvals and review from My Work | PROJ-881 | 08 | 3, 5 |
| 9 | Attention badge and push for needs-action items | PROJ-882 | 09 | 5 |
| 10 | My Work and Inbox documentation | PROJ-883 | 10 | all code phases |

Later work (D14) is filed one Issue per feature: PROJ-884 to PROJ-895 under the Goal "My Work and Inbox as one personal workspace", and PROJ-896 to PROJ-901 under "Team and organization work visibility".

## Workers

Duet (cloud Claude, Opus) implements whole phases from this branch later, one stacked PR per phase into `feat/my-work-and-inbox`. The planning orchestrator reviews each diff in full, then opens the single PR to `main` when all code phases are merged. Duet does the work itself and never delegates to Claude Code. If Duet is unavailable: Codex Sol medium, then claude2 or claude3 Sonnet. Phase 10 (documentation) goes to Gemini Hydrogen or a free model.

## Risks

- **Schema.** Phase 3 adds columns to `projects_notifications`. Dev and prod share one database (pre-launch), so the migration is additive only, with nullable columns and backfilled defaults.
- **Moving routes.** Phase 5 deletes `/inbox` and `/notifications`. Shortcuts (`src/features/projects/shortcuts/registry.ts:148`), the home destination choice and the More menu must move in the same PR.
- **Agent notifications that spam.** One Run can emit many events. Phase 3 uses `dedupeKey` per Run and state, and Phase 5 groups items by subject.
- **Live View drift.** If My Work computes "running" its own way, the stale "Active now" incident repeats. Phase 2 must import the same resolver (D07).
- **Phone width.** Four views must fit 390 px. Each phase takes a phone screenshot.

## Verification

Each phase:

- scoped vitest files for the changed modules
- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- web `tsc --noEmit` with a 4 GB heap
- a 390 px phone screenshot and a desktop screenshot of every page it changes

Before the main PR: the full typecheck, lint on changed files, and a browser walk-through of Today, Inbox (read, done, snooze, open a capture, promote it), Issues, Activity and layout editing.
