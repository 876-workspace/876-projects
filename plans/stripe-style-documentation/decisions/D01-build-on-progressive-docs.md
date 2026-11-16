---
id: D01
status: proposed
date: 2026-11-16
---

# D01: Build on Progressive Docs; amend its decisions, replace nothing

## Context

The owner, 2026-11-16, after reading PROJ's API reference: the sidebar is "ugly, not the way Stripe does theirs", there are two layers of breadcrumbs and tabs, and "we're updating necessary structure and instructions right now in the application itself but we're not rewriting documentation". Four independent reviews (the orchestrator's report D, agy report C, ChatGPT Codex's plan, and the owner's screenshots) reach the same conclusion: the accepted decisions of `plans/progressive-documentation-standard` (PD-D25 reference layout, PD-D27 catalog, PD-D28 reference sets, PD-D31 readers and maintainers, PD-D32 shown once, PD-D34 software as it is, PD-D35 identity) are right. What fails is how they were finished and adopted:

- PD Phase 17 (PROJ's first map, page placement, generated API reference and error catalog) never ran. It has no report. So PROJ has one product instead of five, and old agent-written `endpoint` pages fill the API reference.
- The reader still renders the project frame around documentation, along with maintainer data.
- Templates describe fields, not finished pages. No title rule exists and no check runs on titles.

## Decision

- This plan amends PD-D25, PD-D27, PD-D28, PD-D31 and PD-D34 and finishes PD Phase 17. It does not replace the Progressive Docs model, storage, tools, requirements, preferences or approval.
- In this plan's files, the earlier plan's decisions are written `PD-Dnn`, and this plan's own decisions are `Dnn`.
- No new service, database table, editor, renderer or document format. Prefer zero migrations. A migration is allowed only where a decision below names a stored field (D06 `sidebarLabel`, D05 field tiers live in code, not data).

## Why

The architecture already computes what an owner needs: products, doc sets, reference menus, readiness, gaps. Rebuilding it would cost weeks and re-open settled choices. The defects are in presentation, naming, instructions and adoption.

## Rejected

- Replacing Progressive Docs with an off-the-shelf docs site (Mintlify, Docusaurus). That would lose computed requirements, the Software map and agent tools.
- A fresh "documentation platform" initiative. The owner is pausing big Projects features after this run.
