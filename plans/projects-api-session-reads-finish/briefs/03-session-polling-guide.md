# Agent session polling and API load guide

Issue: PROJ-1211. Branch: `perf/session-reads-finish-03-guide` from `perf/session-reads-finish` after Phases 1 and 2 are merged into it. Report: `plans/projects-api-session-reads-finish/reports/03-session-polling-guide.md`.

## Objective

One guide for engineers changing `cli/`, `mcp/` or `apps/api` session code: how agents report and read session state, and what each call costs.

## Requirements

- Read the merged code and the reports of Phases 1 and 2, and of `plans/projects-api-load-follow-ups`.
- Cover: the full read and the status view; ETag and `304`; daemon poll intervals and skip rules; the hook cache and combined updates; token and configuration caches with their delays; liveness writes and when they skip; the reconcile cron; per-route costs before and after.
- Stripe-style page: short sections, one table of intervals and caches, SDK call examples.
- Write the page as Markdown in the report file under a `## Guide` heading. Do not add docs files elsewhere in the repository; the orchestrator publishes it to 876 Projects.

## Constraints

Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.

## Verification

Every interval, route and path in the guide matches the integration branch.

## Deliverables

A pull request into `perf/session-reads-finish` containing only the report file.
