---
id: D33
status: accepted
date: 2026-11-14
amends: D16
---

# D33: Visible fixes first, and PROJ is the first Project adopted

## Context

The owner, 2026-11-14, chose "visible fixes first": the Docs home and product tabs, the status table moved to Maintain, empty and repeated sections removed, the Draft state fixed and the approval setting; then PROJ's pages cleaned up and rewritten; then the rest of this plan. He is reading PROJ's Docs now, and PROJ is the Project whose code is in this repository.

D16 ordered this plan after the definitions plan and put adoption last, starting with Invoice. The definitions plan's Phases 1–9 are merged (`plans/software-definitions-and-planning-defaults/runbook.md` §4), so this plan can start.

## Decision

- A new **Wave 0** runs first: Phases 14 (approval preference and readiness), 15 (reader clean-up), 16a–16c (catalog, hub, product pages, reference sets) and 17 (PROJ's first map and clean-up, orchestrator).
- Phase 11 is split:
  - **11a** documents PROJ at depth `extensive`, from this repository, as soon as Phases 1–4 and Wave 0 are merged. It uses ordinary Briefs until Phase 7c adds the `documentation` kind.
  - **11b** keeps the rest of the old Phase 11 (CLOUD, INV, CONS from the monorepo, the Undecided step and the owner's reading) and its preconditions.
- The first areas the owner reads are PROJ's: the MCP server, the Projects API reference, and the Projects web app's Issues and Plans areas. Invoice's Invoices and Payments follow in 11b.
- Phase 18 (merge verification and missing sources) and Phase 19 (MCP tools reference) are added to Wave 2.
- Phase 8d moves into Phase 16c, which builds the reference layout inside a reference doc set. Phase 8a no longer adds a "Reference" entry per Application: the product tabs replace it.

## Why

The owner judges the plan by what PROJ's Docs looks like. Fixing the reader and PROJ's own content first shows the standard working on the code he is building now; the deeper work (depth, gaps, generators, views) then improves pages he already reads.

## Rejected

- Keeping D16's order: no visible change until the end of Wave 3.
- Rewriting PROJ's pages before Phases 1–4: the templates and required fields change in Phase 2 and 4, and every page would be rewritten twice.
