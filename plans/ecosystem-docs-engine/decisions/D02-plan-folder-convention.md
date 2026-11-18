---
id: D02
status: accepted
date: 2026-11-18
---

# D02: The plan folder is the convention, and it is temporary

## Context

Plans landed in `docs/plans`, `plans/` or nowhere, were never removed, and one run extended an older plan instead of writing its own.

## Decision

Every repository uses `plans/<slug>/` (plan.md, decisions/, briefs/, reports/, runbook.md when delegated, research/ when needed). The runbook status table is the checklist. It lives on the feature branch while work runs, so both machines see it. `run finalize` imports it; the final PR deletes it. A completed Plan is read-only; a later run writes a new plan that links the earlier one (plan.supersede).

## Why

Branch-local folders are reviewable and shared across hz-main and foxy-boxy; 876 keeps the permanent record; immutability keeps history honest.

## Rejected

A git-ignored `.876/runs/<id>/` scratch folder (not shared between machines, not reviewable in the PR).

## Consequences

Phase 2 enforces immutability and deletion; Phase 7 imports and deletes existing folders.
