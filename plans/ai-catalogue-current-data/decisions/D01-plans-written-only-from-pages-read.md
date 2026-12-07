# Plans are written only from pages the worker read

Status: accepted · Owner, 2026-12-07

## Context

The 2026-12-06 seed stamped every plan `checkedAt: '2026-12-06'` but carried names and plans from before October 2026.

## Decision

A plan is added or changed only from a vendor page the worker opened in this run. For every plan, `research/plan-sources.md` records the URL, the date read and the exact price and limit text quoted from the page. `checkedAt` is the date the page was read. A value the page does not state stays null and is explained in `notes`. When a page cannot be opened, the plan is left unchanged and listed under "Not checked" in the report.

## Consequences

The research file is the evidence the orchestrator reviews. Plans from pages that block automated reading stay as they were until a person checks them.
