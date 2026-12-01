# Fleet queue rota and week calendar

Phase 7 of plans/console-design-system (PROJ-242). Depends on Phase 3.

## Objective

Redesign fleet Queue (`src/app/(app)/fleet/queue`) after frame `f07.png` and the Calendar (`calendar`, `calendar/events/[eventId]`) after frame `f03.png`.

Read `plans/console-design-system/research/video-layouts.md` and look at the frame named in the objective (in `research/frames/`) before designing. The video gives structure only; colour, type and charts follow Console DESIGN.md (decision D03).

## Scope

Those routes, `src/features/fleet/` and the calendar feature components.

## Requirements

1. Queue: a week or day timeline with one lane per machine, worker blocks per Execution (running, queued, finished), a current-time line, and a capacity bar under the lanes. Below it a load table per machine or account with inline bars. A right rail with the admission order and the next queued items. Use only fields the fleet API returns.
2. Calendar week view: all-day band, event blocks with a toned left edge, current-time line, and Today, previous and next controls with a view switch.
3. Event popover or detail: title, time, attendees, tabs for the sections the event already has, linked records as chips, and existing RSVP or actions. No AI summary unless Projects already stores one.
4. Phone: Queue lanes become a list; Calendar uses a day view.
5. Screenshots into `reports/07-screenshots/`.

## Out of scope

New calendar data or event fields.

## Constraints

- Work only in `/root/wt/projects-design-system` (branch `feat/console-design-system`). Do not commit, push or open a pull request; the orchestrator commits after review.
- Source of truth: `/root/projects/876/apps/console/src/design-system/` and `/root/projects/876/apps/console/DESIGN.md`. Read DESIGN.md and `src/design-system/README.md` there before starting. Do not edit the 876 repository.
- Read the Projects rules for the paths you change first: `.agents/rules/frontend/index.md` and the rows it points to.
- Keep Console file paths, module names and exports (decision D02). Map 876 package imports to Projects equivalents: `@876/core/utils` to `@/lib/utils`, `@876/ui/*` to `@/components/ui/*`. Copy a small missing module in only when Projects has no equivalent, and list it in the report.
- Pre-launch rules: no compatibility re-exports, aliases or adapters. Delete what you replace.
- Components read tokens only: no raw Tailwind palette colours, no hex, no `dark:` colour overrides.
- Use pnpm only. Run typecheck and tests through the repository scripts (they go through `scripts/heavy.mjs`). Run tests scoped to the folders you changed, not the whole suite.
- Use only data the Projects API already returns. Never invent a metric or placeholder value (decision D03).
- If you run out of quota or time, stop cleanly and write an interrupted report listing done and remaining folders.

## Verification

Report each check with its real result, or as not run with the reason:

| Check | Command |
| --- | --- |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Scoped web tests | `pnpm test:web <changed folders>` |

## Deliverables

The changed files and report `plans/console-design-system/reports/07-rota-and-week-calendar.md`.
