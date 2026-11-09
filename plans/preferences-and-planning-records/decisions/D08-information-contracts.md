---
id: D08
status: proposed
date: 2026-11-09
---

# D08: Information contracts with semantic sections, not fixed headings

## Context

Worker reports here use different headings ("Outcome / Changes / Checks / Deviations", "Route audit / Exact lint command / Orchestrator test handoff", "Files by group / Verify / Undone", "Changes / Verify"). Many are fine for their kind of work. The user wants a consistent `##` structure that organizations can configure, without over-steering frontier models. Revision 1 mapped synonyms onto fixed headings. The Codex draft proposed validating information rather than headings, with role-aware templates.

## Decision

- Templates (guidance `kind: template`) define sections `{ key, heading, synonyms, use: required | conditional | recommended | optional | disabled, when?, purpose }` for plans, briefs, small briefs, decisions, shared rules, and reports per role (implementation, research, review, verification, orchestration). Recovery reports are fixed by the daemon.
- Headings are free, and orchestrators add any sections they want.
- A shared completeness evaluator reports missing required or conditional information, verification gaps and unsupported claims as **non-blocking** findings. Nothing is failed or relaunched for format, and recovery reports count as "unavailable, not passed".
- `reports.style` (`adaptive` default | `structured` | `strict`) and the detail-level keys tune presentation.

## Why

Comparable evidence without uniform prose. Briefs get rich structure for weak workers while orchestrators stay free.
