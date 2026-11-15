---
id: D02
status: accepted
date: 2026-11-15
---

# D02: `/v1/` becomes `/v0/` in one coordinated window

## Context

Every route in both repositories is under `/v1/` (about 1,350 references in Community, 2,900 in the monorepo). The user
approved the cut on 2026-11-15. Clients include the Projects web app, MCP, CLI, SDK, Projects Cloud, every 876 app's
server clients, Netlify function redirects, cron paths, and **registrations held by other systems**: GitHub App and
repository webhooks, Stripe webhooks, Twilio callbacks, WorkOS redirect and webhook URLs, OAuth callback URLs.

## Decision

- The prefix becomes `/v0/` everywhere. No `/v1/` alias, no redirect.
- The change ships in **one window**: every service and every client deployed together, producer services first,
  then apps, then external registrations updated, then smoke checks.
- Phase 01 produces the complete list of external registrations; Phase 05 cannot start without it.
- The window waits for the other agent's current deploys and for the Vercel return (about 2026-11-29) or a new credit
  month, because about 14 Netlify production deploys cost about 210 of 300 monthly credits.

## Why

The user asked for it explicitly, and a pre-release platform is the cheapest moment. A redirect or alias would be the
compatibility layer the v0 rule forbids.

## Consequences

Running MCP and CLI builds on developer machines stop working at the window and must be rebuilt; the runbook lists
them. Phase 05 is the only phase that needs the user's go-ahead on the day.
