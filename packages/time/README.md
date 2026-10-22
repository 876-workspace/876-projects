# @876/time

Request-only client for the 876 Time service (`apps/time-api`). Time owns the
fact that work happened: entries, running timers, timesheets, internal approval,
and Time preferences. It stores no money — no `billable` flag, rates, customers,
or invoices — and its schemas reject those keys.

## Entrypoints

| Import               | Caller                                   |
| -------------------- | ---------------------------------------- |
| `@876/time/session`  | BFF routes acting for the signed-in user |
| `@876/time/service`  | scoped service/integration callers       |
| `@876/time/operator` | internal-key callers (server-only)       |

`@876/time` itself exports the shared types and Zod schemas. The client is
transport only: no session state, no cookies, `{ data, error }` envelopes, and
Unix-second timestamps. Business rules — one running timer per worker, timesheet
transitions, rounding — live in the service, not here.

## Commands

```bash
pnpm --filter @876/time typecheck
pnpm --filter @876/time test
pnpm --filter @876/time lint
```

See `docs/time-tracking.md` and `.claude/rules/time-tracking.md` for the
ownership boundary.
