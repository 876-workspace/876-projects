---
id: D14
status: accepted
date: 2026-11-13
---

# D14: Every implementation report explains the code it produced

## Context

The implementation report template (`report-implementation` in `sdk/src/guidance/contracts.ts`) has: outcome, work, changes, contracts, decisions, verification, out-of-scope, not-done, handoff. "Changes" is a table of paths. Nothing asks the worker to explain how the result works. The owner reads the code and wants to understand what was generated; many users never open the code at all.

`evaluateReport` already checks a submitted report against its template and returns findings for missing sections.

## Decision

- The template `report-implementation` gains a required section after `changes`: key `walkthrough`, heading "How it works now" (`guidance/planning-records.md` §6). It explains, for someone who will not read the code: where it starts, each step in order as `path#function`, the rules applied and where each is enforced, and the first file to read.
- `evaluateReport` reports it missing like any other required section. No new mechanism.
- `phase_docs_draft` includes the walkthrough of each completed report in the phase, under the heading "How it works now", ahead of the changed paths.
- The report template in every run's `briefs/00-shared-rules.md` carries the same section (`guidance/planning-records.md` §9).
- Research, review and recovery reports are unchanged.

## Why

The worker that just wrote the code is the cheapest and most accurate source of an explanation, and the report is already required. The explanation then has two readers: the reviewer, who checks it against the diff, and the orchestrator, who turns it into pages.

## Rejected

- A separate "explanation" document per brief: one more file, the same content.
- Making the worker write the feature page directly: workers publish pages for what they changed already; pages that span workers are the orchestrator's, and it needs each worker's account to write them.
