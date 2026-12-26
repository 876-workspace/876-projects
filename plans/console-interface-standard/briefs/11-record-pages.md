# Record headers, neighbours, identity marks and not-found pages

Issue: PROJ-865 · Plan: Console interface standard in Projects, Phase 11 · Report: `reports/11-record-pages.md`

## Objective

Record pages keep one steady header while tabs change, step through the list they came from, and explain a missing record.

## Check first

- `notFound()` is called in 88 places and `src/app` has no `not-found.tsx`, so people see the framework's default page.
- The issue, project and goal pages: find which draw their header inside the tab page instead of a `layout.tsx`.

## Requirements

Requires Phase 2. Neighbours need Phase 6.

1. **Steady header.** For issues, projects, goals, initiatives, plans, runs, cycles, customers, engagements, teams and users, the record header and tab bar live in the record's `layout.tsx` and use `RecordDetail`. Changing tab keeps the header mounted, the scroll position sensible and focus on the tab. A header read shared by the layout and page goes through one cached loader.
2. **Tab bar.** Use the icon tab bar as in Console's user and organization records. More than six tabs go under More.
3. **Neighbours.** Copy Shared UI `views/use-record-neighbours.ts` and `record-close-button.tsx`. The API answers previous and next for a record under the list's `view`, `filter`, `sort` and `q`, using `collection-neighbours.ts` from Phase 3. Start with issues, projects, goals and runs. A record that no longer matches its view shows no neighbours and still opens.
4. **Not found.** Copy Shared UI `not-found/`. Add `src/app/(app)/not-found.tsx`, one for each main record route, and one for public and portal routes. The page says what is missing, offers the way back to the list the person came from, and does not reveal whether a record exists that they may not see. Send no record ID to telemetry.
5. **Identity marks.** Copy Shared UI `identity/`, `components/entity-label.tsx`, `user-avatar.tsx`, `app-mark.tsx` and `org-avatar.tsx`. People, teams, projects, customers, agents and apps show the same mark in lists, headers and pickers. AI models keep the marks in `src/ai/branding`.

## Out of scope

What each tab contains, the activity timeline (Phase 12).

## Verification

- A test that the header stays mounted between two issue tabs
- A test that a hidden record and a missing record give the same page and status
- Neighbour tests across a page boundary and under a sort with equal values
- `tests/ui/projects/adaptive/records.spec.ts`
- Screenshots of an issue, project, goal and run record, and each not-found page
