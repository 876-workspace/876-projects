# What this delivery covers, and what it leaves out

## Context

Two long proposals (Codex and this orchestrator) listed hundreds of possible insights, reports and components. Owner, 2026-12-04: plan it all out in full.

## Decision

**In this delivery, in order (Phases 1–17):** the metric registry and batch query; My Work data; insight tiles; list status view headings; project overview, Home and My Work on tiles; flow metrics (cycle time, lead time, reopened, scope change); Goal and Issue overviews; the report contract and run endpoint with existing reports migrated; the Reports Center and viewer; saved and pinned reports; metric reads in the MCP; next Issue suggestions; custom dashboards; fleet and execution insights; the Console statistics source; docs.

**Not in this delivery:**

- a separate analytics database (ClickHouse);
- user-defined formulas, pivot tables or a free-form report builder;
- scheduled or emailed reports;
- model leaderboards or "best model" scores;
- per-Issue AI cost allocation;
- AI-computed statistics;
- financial or client statistics in Projects core;
- new PostHog events;
- drag-and-drop dashboard editing;
- shared organization dashboards.

Each can become its own Issue when there's a need and enough recorded data.

## Rationale

The included phases build on each other and reuse one calculation path. The excluded items either need data Projects doesn't record yet, risk misleading numbers, or duplicate what the shared metric and report contracts already do.
