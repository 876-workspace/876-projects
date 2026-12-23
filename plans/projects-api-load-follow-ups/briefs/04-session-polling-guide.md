# Agent session polling and API load guide

Issue: PROJ-1211. Written after the deploy, from the merged code on `main`, by Gemini Neon.

## Objective

One guide for engineers changing `cli/`, `mcp/` or `apps/api` session code: how agents report and read session state, and what each call costs.

## Requirements

- Read the merged code of PROJ-1206 and of Phases 1 to 3 here, and their reports, first.
- Cover: the status view and batched status read; the full read; daemon poll intervals and skip rules; hook coalescing; client caches; liveness writes; the reconcile cron; per-route costs from `reports/deploy-and-measure.md`.
- Stripe-style page with one table of intervals and caches. Publish with the `docs.write` workflow; no docs files in the repository.

## Verification

Every interval, route and path in the guide matches `main`.

## Deliverables

The published page and `plans/projects-api-load-follow-ups/reports/04-session-polling-guide.md`.
