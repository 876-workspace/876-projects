# Fleet queue rota and week calendar report

Phase 7 of `plans/console-design-system` (Issue PROJ-242, branch `feat/console-design-system`).

Status: **completed** (ready for orchestrator review, host-level typecheck, and Playwright screenshots).

## Outcome / Summary

Redesigned Fleet Queue (`src/app/(app)/fleet/queue`, `src/features/fleet/`) after reference frame `f07.png` and Calendar (`src/app/(app)/calendar`, `src/app/(app)/calendar/events/[eventId]`, `src/features/projects/`) after reference frame `f03.png`, built strictly on Console modules in `src/design-system/` and real data returned by existing Projects APIs (decision D03). Made zero edits to `apps/api`, `sdk`, or `src/design-system/`, and kept all existing tests and routes green.

Key capabilities delivered:
1. **Fleet Queue rota (`f07.png`):**
   - **Day / Week machine timeline (`QueueRotaTimeline`):** One horizontal lane per machine (union of `executionBoard` and `fleet.machines`), worker blocks per Execution across `running`, `queued`, `blocked`, `recovering`, and `finished` states (combining `ExecutionBoard`, `FleetStatus`, and `AgentSession` executions with deduplication and non-overlapping track packing), Console `.ds-hatch` stripes on queued/blocked/recovering blocks, click-to-inspect Console `Popover` with links to Execution/Run/Issue, pink current-time hairline with UTC clock pill, `Today` / previous / next controls, `Day` | `Week` `SegmentedControl`, `<SrTable>` accessibility summary, and a real memory/machine **capacity bar** directly under the lanes.
   - **Load table (`QueueLoadTable`):** Console `Table` below the timeline with `By machine` | `By account` switching and inline `.ds-meter` bars (`Memory` % used, `Running`, `Waiting`, `Finished`, `Reserved`, `Pressure` per machine; `Quota used` %, `Window` & reset countdown, `Status`, `Machines`, `Requests` per account).
   - **Admission order & next queued items rail (`QueueAdmissionRail`):** Numbered 4-step admission policy matching `execution-request.policy.ts` (`Fair share`, `Work gates`, `Machine capacity`, `Memory fit & aging`) with live waiting counts per gate, followed by the ordered request list (`running` first, then waiting requests with `#1`, `#2` queue positions and wait reasons).
   - **Phone:** Machine lanes collapse to a vertical per-machine list (`md:hidden`) below `md`.
2. **Calendar week & day views (`f03.png`):**
   - **Week & Day time-grid (`CalendarTimeGrid` + `calendar-week-layout.ts`):** Added `'day'` to `CALENDAR_VIEWS` while preserving `'month'` as the default when `view` is absent. Week (`7` columns) and Day (`1` column) render UTC day headers with solid Today badge, an **all-day / multi-day spanning band** packed into non-overlapping rows, 24-hour timed columns with side-by-side overlap packing, **event blocks with 3px toned left edges** (Console tones per kind), and a pink **current-time line** with UTC time pill.
   - **Toolbar & controls (`src/app/(app)/calendar/page.tsx`):** Single `ResourceToolbar` carrying `ViewHeading`, `Today` / previous / next controls, Console `.ds-segmented` view switch (`Week` | `Day` | `Month` | `List`), `Project` `UrlFilterMenu`, `Add event`, and `ActiveFilterChips`, with ISO `Week N · UTC` subtitle and `CalendarLegend` below.
   - **Event popover (`CalendarEventPopoverContent`):** Clicking any `event` or `meeting` block in Week, Day, or Month view opens a Console `Popover` showing kind badge, relative start timing (`Now` / `In 40m` / `All day`), title, schedule, attendee avatar stack + accepted count, `Join` link (when `meetingUrl` is set), tabs for real sections (`Details`, `Notes` when description exists, `Attendees`, `Reminders` — no AI summary), clickable **linked record chips** (`Project`, `Goal`, `Work item`), Edit/Open actions, and live footer **RSVP** (`Going?` `Accept` / `Tentative` / `Decline` via `eventsClient.respondAttendee`).
   - **Phone:** Week and Month views automatically switch below `md` to an interactive single-day selector strip + 1-column Day time-grid (`md:hidden`).
3. **Event detail (`calendar/events/[eventId]`):**
   - Rebuilt `EventDetailData` on `EventDetailWorkspace` with phone `PageBack` / desktop breadcrumb, toned top-edge Console `Card`, kind badge, relative start timing, `Join` + `Edit`/`Delete` actions (`EventActions`), attendee avatar stack, linked record chips, real section tabs (`Details`, `Notes` when description exists, `Attendees` via `EventAttendeesPanel framed={false}`, and streamed `<Suspense>` `Reminders` via `RemindersPanel`), and a persistent footer RSVP bar when the viewer is an attendee. No AI summary tab or placeholder data.

## Work performed & how it works now

### Fleet Queue (`src/app/(app)/fleet/queue/page.tsx`, `src/features/fleet/`)
- `src/app/(app)/fleet/queue/page.tsx`: Loads `projects.delivery.machines.executionBoard`, `projects.delivery.fleet.retrieve`, and `projects.agentSessions.list({ state: 'all', limit: 100 })` in parallel and hands them to `QueuePage`.
- `src/features/fleet/queue-rota-model.ts`: Pure UTC timeline projection, anchor shifting (`day`/`week`), block deduplication (requests + sessions + machine agents), track packing, fleet capacity aggregation, machine/account load rows, 4-step admission gate counts, and FIFO queue numbering.
- `src/features/fleet/queue-rota-timeline.tsx`: Desktop horizontal lanes, Console `Popover` block inspector, pink current-time hairline, capacity meter strip, `<SrTable>`, and phone vertical lane list.
- `src/features/fleet/queue-load-table.tsx`: Tabbed `By machine` / `By account` Console `Table` with inline `.ds-meter` bars.
- `src/features/fleet/queue-admission-rail.tsx`: Right rail with numbered admission steps and ordered queue requests (preserving `data-testid="queue-row"` and `data-testid="queue-reason"`).
- `src/features/fleet/queue-page.tsx`: Composes live polling (`useLiveSnapshot` on `fetchBoard` and `fetchFleet`) with the two-column rota workspace (`xl:grid-cols-[minmax(0,1fr)_320px]`), keeping all optional props backward-compatible.

### Calendar & Event Detail (`src/app/(app)/calendar/*`, `src/features/projects/*`)
- `src/types/calendar.ts` & `src/features/projects/calendar-range.ts`: Added `'day'` view support (`resolveCalendarWindow`, `calendarNavHref`, `calendarWindowLabel`), plus UTC helpers `calendarIsoWeek`, `calendarWeekdayShort`, `calendarTimeUtc`, and `calendarNowUtcSeconds`.
- `src/features/projects/calendar-entries.ts`: Added `CALENDAR_KIND_TONES` and toned left-edge borders on `CALENDAR_KIND_STYLES`.
- `src/features/projects/calendar-week-layout.ts`: Pure all-day/multi-day row packing, timed overlap column splitting, default scroll-hour selection, and current-time indicator calculation.
- `src/features/projects/components/event-summary-helpers.ts`: Shared schedule formatting, initials helper, relative timing label, attendee counts, and linked-record chip builder.
- `src/features/projects/components/calendar-event-popover.tsx`: Console `PopoverContent` with toned top edge, header, attendee stack, section tabs, `LinkedRecordChips`, and footer RSVP.
- `src/features/projects/components/calendar-time-grid.tsx`: Interactive Week, Day, and Month calendar grids plus phone single-day view (`PhoneDayCalendar`) and drift-free 60s current-time tick.
- `src/features/projects/components/calendar-data.tsx` & `src/app/(app)/calendar/page.tsx`: Server-side parallel fetch of calendar entries, projects, events, member labels, and viewer reminders; unified toolbar with Today/Prev/Next and view switch.
- `src/features/projects/components/event-detail-workspace.tsx`, `event-attendees-panel.tsx`, `event-actions.tsx`, and `src/app/(app)/calendar/events/[eventId]/_components/event-detail-data.tsx`: Upgraded Event detail onto Console tabbed workspace, avatar rows, Console outline/destructive actions, and streamed `RemindersPanel`.

## Changed files

24 uncommitted files in `/root/wt/projects-design-system` (11 modified, 13 added including this report; zero commits, pushes, stashes, or branch switches; zero edits to `apps/api`, `sdk`, or `src/design-system/`):

- Modified (11):
  - `src/app/(app)/calendar/events/[eventId]/_components/event-detail-data.tsx`
  - `src/app/(app)/calendar/page.tsx`
  - `src/app/(app)/fleet/queue/page.tsx`
  - `src/features/fleet/fleet-board-pages.test.tsx`
  - `src/features/fleet/queue-page.tsx`
  - `src/features/projects/calendar-entries.ts`
  - `src/features/projects/calendar-range.ts`
  - `src/features/projects/components/calendar-data.tsx`
  - `src/features/projects/components/event-actions.tsx`
  - `src/features/projects/components/event-attendees-panel.tsx`
  - `src/types/calendar.ts`
- Added (13):
  - `plans/console-design-system/reports/07-rota-and-week-calendar.md`
  - `src/features/fleet/queue-admission-rail.tsx`
  - `src/features/fleet/queue-load-table.tsx`
  - `src/features/fleet/queue-rota-model.test.ts`
  - `src/features/fleet/queue-rota-model.ts`
  - `src/features/fleet/queue-rota-timeline.tsx`
  - `src/features/projects/calendar-week-layout.test.ts`
  - `src/features/projects/calendar-week-layout.ts`
  - `src/features/projects/components/calendar-event-popover.tsx`
  - `src/features/projects/components/calendar-time-grid.tsx`
  - `src/features/projects/components/calendar-views.test.tsx`
  - `src/features/projects/components/event-detail-workspace.tsx`
  - `src/features/projects/components/event-summary-helpers.ts`

No Console modules needed to be copied from `/root/projects/876/apps/console/`; every needed Console module (`Card`, `Table`, `SegmentedControl`, `Popover`, `Avatar`, `Badge`, `Button`, `FactList`, `FactRow`, `Callout`, `Empty`, `ResourceToolbar`, `ViewHeading`, `Page`, `PageBack`, `PageTitle`, `Skeleton`, and `.ds-meter`/`.ds-hatch`/`.ds-segmented`) already existed in `src/design-system/`.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Queue rota model unit tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/queue-rota-model.test.ts` | 1 file passed, 3/3 tests passed | observed |
| Fleet board & Queue page tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-board-pages.test.tsx` | 1 file passed, 7/7 tests passed | observed |
| Fleet view-model tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-view-model.test.ts` | 1 file passed, 9/9 tests passed | observed |
| Fleet model tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-model.test.ts` | 1 file passed, 13/13 tests passed | observed |
| Calendar week/day layout tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/calendar-week-layout.test.ts` | 1 file passed, 3/3 tests passed | observed |
| Calendar range tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/calendar-range.test.ts` | 1 file passed, 22/22 tests passed | observed |
| Calendar entries tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/calendar-entries.test.ts` | 1 file passed, 12/12 tests passed | observed |
| Calendar grid, popover & event detail tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/components/calendar-views.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Event attendees panel tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/components/event-attendees-panel.test.tsx` | 1 file passed, 6/6 tests passed | observed |
| Reminders panel tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/components/reminders-panel.test.tsx` | 1 file passed, 7/7 tests passed | observed |
| No raw colours guard | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/theme/no-raw-colours.test.ts` | 1 file passed, 20/20 tests passed (0 violations in `src/`) | observed |
| No legacy wrapper imports | `grep -rE "design-system/[a-z]+/projects-" src` | 0 matches | observed |
| Protected directories untouched | `git diff --stat -- apps/api sdk src/design-system` | 0 changes | observed |
| Scoped ESLint (all 23 changed TS/TSX files) | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/eslint <23 changed files>` (2 batches: 9 + 14) | Exit 0 (0 errors, 0 warnings) | observed |
| Typecheck (`pnpm typecheck` / full `tsc`) | `pnpm typecheck` | Forbidden on this 3.7 GB RAM host per Brief constraint | not run |
| Full lint / full test suite | `pnpm lint`, `pnpm test` | Scoped ESLint and single-file Vitest run per Brief memory constraint | not run |
| Screenshots (`plans/console-design-system/reports/07-screenshots/`) | Playwright screenshots (light/dark, desktop/phone) | Requires `next dev` / `next build`, which are forbidden on this 3.7 GB RAM host | not run |
| Docs check | `projects_workflow` `docs.check` on all 23 changed source/test paths | Refused by 876 Projects MCP (`Supply project or set PROJECTS_PROJECT_ID`; with `project: "PROJ"`, `project is outside the authorized scope`). Phase 8 covers documentation | not run (876 MCP refusal) |

## Not done & follow-up actions

- **Host-level verification before commit:** Run `pnpm typecheck` and capture light/dark desktop and phone Playwright screenshots of `/fleet/queue`, `/calendar?view=week`, `/calendar?view=day`, and `/calendar/events/[eventId]` into `plans/console-design-system/reports/07-screenshots/` on a host with sufficient RAM.
- **API data gaps omitted per D03 (no placeholder values invented):**
  - `f07.png` shows an hour-by-day activity heatmap and shift swaps list. Projects' fleet API returns `heavyStats.daily` (daily totals, not hourly buckets) and has no worker swap requests, so both were omitted per D03.
  - `f07.png` shows explicit worker-slot totals per machine; `Machine` does not currently return `maxWorkers` in `FleetStatus`, so the capacity bar and machine load table show real memory utilization (`used / total GB`, `% used`) and online machine counts instead of invented slot limits.
  - `f03.png` shows an AI summary tab on the event popover; `ProjectEvent` does not store an AI summary, so no AI summary tab or `.ds-insight` surface was added (Requirement 3 & D03).
- **Documentation:** Phase 8 (`08-documentation.md`) owns publishing 876 Projects documentation for the design system and redesigned Fleet Queue / Calendar layouts.
