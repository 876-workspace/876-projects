# Phase 05: `/v1/` → `/v0/` (index)

Decision D02. One coordinated window. Prerequisites: Phase 01 report §A (complete list, external registrations
included), Phases 03 and 04 committed, the other agent's deploys finished, the user's go-ahead, and the window in
plan §9.

## Rules for every chunk

- Change our own prefixes only: `/v1/` → `/v0/` in route mounts, path builders, client base paths, tests, fixtures,
  docs, Netlify redirects and function paths, cron paths, Vercel config.
- **Never change third-party URLs**: any `https://<host>/v1/…` whose host is not ours (`googleapis.com`, `stripe.com`,
  `api.openai.com`, `api.anthropic.com`, `api.workos.com`, `api.resend.com`, `api.twilio.com`, …), and **OpenTelemetry
  paths** `/v1/traces`, `/v1/metrics`, `/v1/logs` (an external standard that harnesses call). Phase 01 §A lists them;
  if unsure, leave it and list it in the report.
- Test hosts (`projects.test`, `work.example.test`, …) are ours: change them.
- No alias, no redirect from `/v1/`.
- Mechanical edit is fine (a scripted replace limited to the chunk's paths, followed by a grep for the exclusions
  above and a manual check of every remaining `/v1/`).

| Chunk | Paths                                                                                                                                                                                                                           | Worker      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 05a   | Community: `apps/api`, `sdk`, `mcp`, `cli`, `src`, `deploy`, `vercel.ts`, docs                                                                                                                                                  | Hydrogen    |
| 05b   | Monorepo: `apps/api`, `packages/core`, `packages/account`, `packages/platform`, `packages/server`                                                                                                                               | Hydrogen    |
| 05c   | Monorepo: `apps/billing-api`, `apps/billing-worker`, `packages/billing`, `apps/documents-api`, `packages/documents`, `apps/storage-api` (FastAPI), `packages/storage`                                                           | Hydrogen    |
| 05d   | Monorepo: work, time, crm, communications, widgets, personalization (apps and packages)                                                                                                                                         | Hydrogen    |
| 05e   | Monorepo: `apps/invoice`, `apps/console`, `apps/enterprise`, `apps/876`, `apps/projects`, `packages/invoice`, `packages/console`, `packages/projects-*`, `packages/ui`, `scripts/`, every `netlify.toml`/`vercel.json`, `docs/` | Hydrogen    |
| fix   | One Sonnet high pass over each chunk's diff with the chunk's report                                                                                                                                                             | Sonnet high |

Each chunk's brief is this file plus its row: the worker edits only its paths, runs that area's tests, and reports
every `/v1/` it left and why.

## The window (orchestrator, with the user)

1. Rebuild the Community SDK tarball and bump `projects/pin.json` + `vendor/projects-sdk/provenance.json` in the
   monorepo branch (the tarball must speak `/v0/`).
2. Deploy order: Core API → Billing API, Documents, Storage, Work, Time, CRM, Communications, Widgets, Personalization
   → Projects API → Projects web → Projects Cloud → Invoice, Console, Enterprise, Account. Draft first, then `--prod`.
3. Update external registrations from Phase 01 §A (dashboards) in the same window.
4. Smoke: sign-in, an Invoice list, a Console organization page, MCP `projects_list`, a Billing webhook test event.
5. Rebuild local MCP and CLI on both servers (`pnpm --filter @876/projects-mcp build`, CLI build) and restart sessions.

Done when: scenario K (plan §12) passes: `grep -rn "/v1/"` in both repositories shows only third-party URLs, OTLP paths,
migrations and history.
