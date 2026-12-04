# What is built now, later, or not at all

## Context

Two long proposals (Codex and this orchestrator) list hundreds of possible insights, reports and components.

## Decision

**Now (this delivery):** metric registry and batch query with the first 15 metrics; My Work data; insight tiles; project overview, Home and My Work on tiles; status view headings on Issues, Goals, Initiatives and Plans; docs.

**Later (Issues under the Goal):** Reports Center on a shared report contract, with saved and pinned reports (PROJ-311); Console statistics source (PROJ-312); custom dashboards and an insight catalog (PROJ-313); fleet and execution insights (PROJ-314); metric reads in the MCP (PROJ-315); cycle time, lead time and scope history (PROJ-316); next Issue suggestions (PROJ-317).

**Not at all for now:** a separate analytics database (ClickHouse), user-defined formulas or a report builder, model leaderboards or "best model" scores, per-Issue AI cost allocation, AI-computed statistics, financial or client statistics in Projects core, new PostHog events, and a standalone insight definition registry before custom dashboards need one.

## Rationale

The first set fixes what the owner sees daily and lays the foundation every later item uses. The rest needs historical data, the fleet work, or a product decision first.
