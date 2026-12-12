---
unitKey: "ui-surface:./calendar/week-and-event-detail"
kind: "ui-surface"
project: "PROJ"
title: "Week calendar and event detail"
sidebarLabel: "Week calendar"
summary: "Browse project milestones, cycles and events in Week, Day, Month or List views with anchored event popovers, linked records and live RSVP."
confidence: "observed"
sources:
  - path: "src/app/(app)/calendar/page.tsx"
  - path: "src/app/(app)/calendar/events/[eventId]/_components/event-detail-data.tsx"
  - path: "src/features/projects/calendar-range.ts"
  - path: "src/features/projects/calendar-entries.ts"
  - path: "src/features/projects/calendar-week-layout.ts"
  - path: "src/features/projects/components/calendar-time-grid.tsx"
  - path: "src/features/projects/components/calendar-event-popover.tsx"
  - path: "src/features/projects/components/event-detail-workspace.tsx"
fields:
  sidebarLabel: "Week calendar"
  purpose: "Provides a UTC time-grid calendar supporting Week, Day, Month and List views plus rich event popovers and a tabbed Event detail workspace. Readers can scan overlapping schedules, inspect attendees and reminders, jump to linked projects, goals or work items, and respond to invitations in place."
  route: "/calendar and /calendar/events/[eventId] (src/app/(app)/calendar/page.tsx, src/app/(app)/calendar/events/[eventId]/_components/event-detail-data.tsx)"
  audience:
    - "Authenticated organization members viewing workspace or project schedules"
    - "Event attendees submitting Accept, Tentative or Decline RSVP responses and editors creating, editing or deleting events"
  regions:
    - name: "Calendar toolbar and legend"
      shows: "Single toolbar row carrying the view heading, Today and previous or next navigation controls, Week, Day, Month and List segmented switch, Project filter menu, Add event action and active filter chips, followed by the ISO week UTC subtitle and tone legend."
    - name: "All-day and hourly time grid"
      shows: "Monday-first UTC column headers with solid Today badge, a packed multi-day and all-day spanning band, 24-hour timed columns with side-by-side overlap packing, event blocks with 3px toned left edges and a pink current-time line with UTC time pill."
    - name: "Event inspector popover"
      shows: "Anchored card for any event or meeting block showing kind badge, relative start timing, title, schedule, attendee avatar stack with accepted count, Join link when a meeting URL exists, real section tabs (Details, Notes, Attendees, Reminders), clickable linked record chips and a live footer RSVP bar."
    - name: "Event detail workspace"
      shows: "Standalone record page with phone back button or desktop breadcrumb, toned top-edge card, Join, Edit and Delete actions, attendee stack, linked record chips, real section tabs (with streamed Reminders) and persistent footer RSVP controls."
  actions:
    - control: "Week, Day, Month and List view switch"
      does: "Switches the calendar layout via URL view state while keeping Month as the default when no view parameter is specified."
      feature: "ui-surface:./calendar/week-and-event-detail"
    - control: "Today, Previous and Next navigation"
      does: "Steps by one day in Day view, seven days in Week view, or one month in Month and List views, or jumps back to the present UTC window."
      feature: "ui-surface:./calendar/week-and-event-detail"
    - control: "Event or meeting block click"
      does: "Opens the rich event popover in Week, Day or Month view; non-event milestones and due items link directly to their owning record."
      feature: "ui-surface:./calendar/week-and-event-detail"
    - control: "Footer RSVP buttons (Accept, Tentative, Decline)"
      does: "Submits the viewer's attendee response directly from the event popover or Event detail page without opening the edit form."
      feature: "ui-surface:./calendar/week-and-event-detail"
    - control: "Project filter menu and Add event button"
      does: "Scopes calendar entries to one project (showing a removable active chip) or opens event creation."
      feature: "ui-surface:./calendar/week-and-event-detail"
  states:
    - state: "Timed and overlapping events"
      shows: "Overlapping timed blocks split cleanly into equal side-by-side columns within their UTC day track, while multi-day and all-day entries pack into stacked rows in the top spanning band."
    - state: "Viewer is an attendee"
      shows: "Displays the Going? footer RSVP bar with Accept, Tentative and Decline controls reflecting optimistic and saved response state."
    - state: "Event without description or meeting URL"
      shows: "Omits the Notes tab when description is empty and omits the Join action when no meeting URL is stored; no synthetic AI summary tab is rendered."
    - state: "Phone viewport"
      shows: "Week and Month views switch automatically to a compact day-selector strip paired with a single-column hourly Day grid."
---

## What it is for

The Calendar and Event detail screens bring project events, meetings, milestones, cycles and due work items together on one Monday-first UTC schedule. Use Week or Day view to scan hour-by-hour timing and resolve overlapping meetings, Month view for long-horizon deadlines, and List view for linear chronological scanning.

Clicking any event or meeting opens an interactive popover directly over the calendar so you can join a call, check attendees, follow linked projects, goals or work items, and RSVP without losing your place. Opening the full Event detail screen presents the same tabbed structure with full attendee management and streamed reminders.

## Layout

### Single toolbar and view controls

`/calendar` places every navigation and filtering control inside one Console toolbar:

- **Left**: the current window label and view heading.
- **Right**: `Today`, `Previous` and `Next` steppers, a four-way segmented control (`Week`, `Day`, `Month`, `List`), a `Project` filter menu and the `Add event` primary action.
- **Below the toolbar**: removable active filter chips when a project filter is active, an `ISO Week N · UTC` subtitle and the tone legend mapping each entry kind to its Console tone.

### Week, Day and Month grids

- **Week (7 columns) and Day (1 column)**: Monday-first UTC headers highlight today with a solid badge. Directly beneath the headers, an all-day and multi-day spanning band packs multi-day blocks into non-overlapping rows with continuation edges. Below that, 24-hour timed columns pack overlapping events side by side with `3px` toned left borders matching each entry's Console tone. When today is visible, a pink horizontal line and UTC time pill tick forward every 60 seconds.
- **Month**: full-week grid cells display tone-coded entries; clicking event or meeting entries opens the same rich popover while milestones and work items link straight to their detail pages.
- **Phone (below `48rem`)**: Week and Month views automatically switch to a single-day phone calendar combining a tappable day-selector strip with a 1-column hourly grid.

### Event popover and Event detail workspace

Both the calendar popover and `/calendar/events/[eventId]` share a consistent anatomy:

- **Top bar**: toned top accent edge, entry kind badge, relative start timing pill (`Now`, `In 40m`, `All day`), event title, formatted UTC schedule and a `Join` button whenever a meeting URL is present.
- **Context row**: overlapping attendee avatar stack with accepted count, plus clickable linked record chips (`Project`, `Goal`, `Work item`).
- **Real section tabs**: `Details`, `Notes` (shown only when a description exists), `Attendees` (with count) and `Reminders`. Because `ProjectEvent` does not store an AI summary, no AI summary tab or gradient insight panel is shown.
- **Footer RSVP bar**: visible whenever the signed-in viewer is listed as an attendee, offering one-click `Accept`, `Tentative` and `Decline` buttons.

## Actions

- **Switch views and navigate dates**: pick `Week`, `Day`, `Month` or `List` from the segmented control; step with `Previous`, `Today` and `Next`. Deep links preserve explicit `from` and `to` timestamps so shared URLs open the exact window copied.
- **Filter by project**: choose a project from the `Project` menu and clear it via the active filter chip row.
- **Inspect or RSVP from the grid**: click any event or meeting block to open the popover, switch between `Details`, `Notes`, `Attendees` and `Reminders`, jump to linked records or edit/open full details, and submit an RSVP response immediately.
- **Manage an event on Event detail**: edit or delete the event, inspect or update attendees, view streamed reminders and respond via the persistent footer RSVP bar.

## States

- **Default view**: omitting the `view` parameter defaults to `month` so existing bookmarks stay stable.
- **Continuation segments**: multi-day all-day events clip cleanly at window edges and drop rounded corners on sides that continue into the previous or following week.
- **RSVP feedback**: submitting an RSVP disables buttons while pending and displays an inline negative callout if the request fails.
- **No synthetic AI summary**: events with no description hide the `Notes` tab, and no fabricated summary tab is ever rendered.

## How it's built

### Routes and feature components

| File | Responsibility |
| --- | --- |
| `src/app/(app)/calendar/page.tsx` & `src/features/projects/components/calendar-data.tsx` | Server route and parallel loader fetching calendar entries, projects, `ProjectEvent` details, member labels and viewer reminders, wired into one Console `ResourceToolbar` |
| `src/types/calendar.ts` & `src/features/projects/calendar-range.ts` | `CALENDAR_VIEWS` (`'month'`, `'week'`, `'day'`, `'list'`), `parseCalendarView` (default `'month'`), `resolveCalendarWindow`, `calendarNavHref`, `calendarWindowLabel` and UTC helpers (`calendarIsoWeek`, `calendarWeekdayShort`, `calendarTimeUtc`, `calendarNowUtcSeconds`) |
| `src/features/projects/calendar-entries.ts` | `CALENDAR_KIND_TONES` and `CALENDAR_KIND_STYLES` applying Console tones and 3px left edges per entry kind |
| `src/features/projects/calendar-week-layout.ts` | Pure layout engine (`buildCalendarTimeGridLayout`) for all-day/multi-day spanning row packing, timed overlap column splitting, default scroll-hour selection and current-time line positioning |
| `src/features/projects/components/calendar-time-grid.tsx` | `CalendarTimeGrid` (Week, Day and Month grids), `PhoneDayCalendar` (`md:hidden` day strip + 1-column hourly grid) and drift-free 60-second current-time ticker |
| `src/features/projects/components/calendar-event-popover.tsx` | `CalendarEventPopoverContent` and `LinkedRecordChips` built on Console `PopoverContent`, `AvatarGroup`, `Badge`, `Button`, `FactList` and `eventsClient.respondAttendee` |
| `src/features/projects/components/event-summary-helpers.ts` | Shared schedule formatting, initials, relative start labels, attendee summary counts and linked-record chip builder |
| `src/app/(app)/calendar/events/[eventId]/_components/event-detail-data.tsx` & `src/features/projects/components/event-detail-workspace.tsx` | `EventDetailWorkspace` with phone `PageBack` / desktop breadcrumb, toned Console `Card`, `EventActions`, `EventAttendeesPanel` (`framed={false}`), streamed `<Suspense>` `RemindersPanel` and footer RSVP bar |
