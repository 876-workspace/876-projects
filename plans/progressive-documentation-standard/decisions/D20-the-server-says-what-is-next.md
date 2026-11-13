---
id: D20
status: accepted
date: 2026-11-13
---

# D20: 876 tells the agent what is known and what is next; no new tools

## Context

The owner wants "an even smarter documentation system … something that can guide the AIs and ensure that detailed documentation is being written", and notes the MCP has a very large number of tools.

What exists:

- `guidance_resolve` returns `compliance: { tasks, evidence }`, computed in `apps/api/src/modules/guidance/guidance.service.ts` from the Run context's `trackingHealth.requirements`, and warnings such as `TASKS_MISSING`.
- `brief_context` returns predicted documentation requirements for the Brief's paths.
- `software_context` returns entity summaries and entry points for a path or concept, when an agent thinks to call it.
- `docs_check` lists requirements with templates. `DOCS_MESSAGES.checkFirst` reminds an agent at `session_end`.

So the pieces of a guided process exist, but documentation is not part of the checklist, and what is already known reaches an agent only if it asks.

## Decision

- **What is known is delivered, not requested.** `brief_context` and `execution_context` gain a block "What is known" for the scope paths: each owning entity with its pages and their states, the Decisions that govern it, and the questions nobody decided there (`guidance/agent-text.md` §13). It is bounded: at most ten entities, unit keys and identifiers only, never page bodies.
- **Documentation joins the checklist.** The tracking health requirements gain one requirement, `docs`, with the states listed under Amendments, each with a line that ends in the next call to make. `compliance` gains `docs`.
- **Every result that ends a stage carries the next step.** `docs_check`, `docs_write`, `execution_report_submit` and `session_end` return the `docs` requirement line. `guidance_resolve` at the boundary `completion` warns with `DOCS_OPEN` while it is pending.
- **No new tool for the process.** The process uses tools that exist; `docs_gaps` (D11) is the only tool this plan adds. The process guide names at most eight tools per role.
- The server never writes documentation and never blocks more than the gate (D08) does. It tells; it does not act.

## To confirm before the child brief

The shape of a tracking health requirement and where the list is built (`apps/api/src/modules/delivery/delivery.context-service.ts`), and what `software_context` returns today, so the block reuses its read.

## Why

An agent follows the last thing it was told. Putting the next call in the result it just received is more reliable than a rule it read two hundred tool calls ago, and it costs no context to carry.

## Rejected

- A `process_next` tool: one more tool to remember, for information that can ride on results agents already read.
- Enforcing the read step: the server cannot know whether an agent read a page, only whether it was offered.
- Delivering page bodies in `brief_context`: unbounded context. The block names the pages; the agent reads the ones it needs.

## Amendments

- 2026-11-13: the documentation requirement uses the states the tracking health checklist already has (`satisfied`, `not-required`, `pending`, `missing`, `failed`, `unavailable`; `resolveTrackingHealth` in `apps/api/src/modules/delivery/delivery.completion.ts`): `missing` when pages are owed, `pending` when pages exist but lack required fields, `satisfied`, `not-required`. `compliance.docs` is `not-required`, `open` or `ready`. Nothing in this decision blocks work (D17).
