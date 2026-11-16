---
id: D12
status: proposed
date: 2026-11-16
amends: PD-D18, PD-D19
---

# D12: Reference is generated; the implementing agent writes; the orchestrator names and places pages and writes critical concepts

## Context

The owner asked whether sub-agents should write documentation, noted that the orchestrator is usually the most capable model, and wants efficiency both for himself and for customers. Codex: the implementing agent writes, the orchestrator verifies, and a docs agent only for large changes. Report C models cost: generated reference plus the warm worker plus server checks is about 0.3× of "worker writes everything" and 0.12× of "orchestrator writes everything", with escalation for 15–20% of changes.

## Decision

1. **Generated first.** API, SDK, data model, error, CLI and MCP references come from collectors (`docs_collect_reference`). Agents add only `purpose`, examples and `sidebarLabel` to generated pages. No agent transcribes signatures or schemas.
2. **Plan time (orchestrator).** The Plan's Documentation section (PD-D19) lists every page the work will add or change, with its **kind, exact title, sidebar label, doc set and group**, and the Brief carries that list. Naming and placement are decided once, by the strongest model, before any worker writes.
3. **The implementing agent writes** the pages its Brief lists, after its code works, while the code is in context. It runs `docs_check`, then `docs_write`, and fixes check findings.
4. **The orchestrator reviews** the page list in the Execution Report and opens each new page once. It rewrites only pages that fail the checks twice or misstate behaviour.
5. **Critical areas.** For authentication, permissions, secrets, money, outbound customer messages and external integrations, the orchestrator (or a strong model it names) writes or rewrites the `workflow`, `business-rule` and `integration` pages itself, after reading the code.
6. **Cross-cutting pages** (`overview`, `architecture`, workflows spanning several workers) are written by the orchestrator from the children's reports (`phase_docs_draft`). Workers never edit them.
7. **Documentation runs** (backfill, `docs_gaps`) use a fast model per entity subtree, with the checks as the gate, and escalation after two failures.
8. **Solo sessions** follow the same order without spawning anyone: plan the pages, code, write, check.

## Why

The strongest model makes the decisions that weak models get wrong (titles, placement, critical rules). The cheapest context does the bulk writing. The checks catch the rest for free.
