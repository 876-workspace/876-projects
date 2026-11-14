---
id: D18
status: accepted
date: 2026-11-13
---

# D18: Documentation is three duties inside the process: read, write, check

## Context

Documentation is told to agents as one step at the end: "before session_end, run docs_check on your changed paths" (core contract), "Docs are a normal finishing step" (`projects/workflows`). Nothing asks an agent to read existing documentation before it plans or changes code, and nothing puts documentation into planning. The owner asked how to "ensure that the planning and the documentation phase is a part of it".

The Live presence contract works because it is three verbs an agent can remember: establish, verify, repair.

## Decision

Documentation has three duties, placed in the eight stages (D17):

| Duty | Stage | What happens |
| ---- | ----- | ------------ |
| **Read** | 2 Understand | `software_context` for the paths or concept: owning entities, their pages, governing Decisions, undecided questions. Pages are read before code. |
| | 3 Plan | The Plan lists the entities it changes, the pages each phase owes, and each undecided question it settles. |
| | 4 Assign | Each Brief lists the pages its worker owes and the Decisions that govern its code. |
| **Write** | 5 Build | `docs_check`, `docs_write`, `docs_check`. |
| | 6 Report | "How it works now" and the pages published. |
| **Check** | 7 Review | The reviewer reads the pages with the diff; the orchestrator writes pages that span workers and links Decisions to entities. |
| | 8 Close | The gate; merge reconciliation marks drafts verified. |

- "Read, write, check" replaces the end-of-work paragraph in the core contract and in the MCP server instructions (`guidance/agent-text.md` §10), and is a card (`projects/cards/docs-loop`, §9).
- Who writes what is unchanged: whoever changes code documents it; the orchestrator owns pages that span workers.
- Undecided questions found while reading are settled at stage 3, as Decisions, by the planner. A worker never decides one; it reports it (D14).
- When the Documentation module is off, every documentation duty is skipped and nothing else in the process changes (D21).

## Why

Reading first is what makes the documentation pay for itself: an agent that reads a page does not rediscover the area from source, and it learns why the code is the way it is. Planning the pages makes documentation a deliverable of each phase, not a chore after it.

## Rejected

- A separate documentation phase at the end of every plan: it is the pattern that produces thin, late documentation, and it loses the author's knowledge.
- A documentation agent that follows every worker: the worker that wrote the code is the cheapest accurate author; the orchestrator already reviews.
