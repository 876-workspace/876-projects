# @876/time-ui

Shared presentation for time tracking: one implementation of the timer, entry
form, tables, calendar, weekly grid, and approval panels. Hosts (Projects,
Invoice, Books) compose it and never fork it.

## Entrypoints

Subpath exports, no barrel and no root barrel import: `duration` (pure parse and
format helpers), `timer-control`, `timer-popover`, `time-entry-form`,
`time-entry-table`, `time-entry-table-skeleton-columns`, `time-entry-detail`,
`time-filters`, `time-calendar`, `weekly-time-grid`, `timesheet-status`,
`approval-list`, `approval-detail`, `worker-timesheet`.

- Presentation only: no fetch, session, permission checks, or service clients.
  Navigation arrives as href strings, and callbacks exist only on `'use client'`
  components (`timesheet-status` and `time-entry-detail` are server-safe).
- No money anywhere: no rates, currency, or amount formatting. Daily-rate mode
  records Full/Half plus an hours-per-day hint.
- A running timer has no pause — there are no segments. Stop, discard, and
  "resume" starts a new entry with the same context. Tick text is `aria-hidden`;
  only start/stop transitions are announced.

Types come from `@876/time`; dependencies are `@876/core`, `@876/time`, and
`@876/ui` (peers React/Next). Hosts must declare the package as a Tailwind
source (`@source` for `@876/time-ui` in `globals.css`) — `pnpm check:transpile`
enforces it.

## Commands

```bash
pnpm --filter @876/time-ui typecheck
pnpm --filter @876/time-ui test
pnpm --filter @876/time-ui lint
```

See `docs/time-tracking.md` and `.claude/rules/time-tracking.md` for the
ownership boundary.
