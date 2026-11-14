---
id: D14
status: accepted
date: 2026-11-13
---

# D14: What nobody decided is listed, and one action turns it into a proposed Decision

## Context

A `business-rule` page has `status` (`specified`, `observed`, `undefined`) and `openQuestions`; a `feature` page has `limits`. An agent that reads code finds choices no person made: a rounding rule, a default, what happens when two things conflict. Today those are fields on separate pages. Nobody sees them together, and nothing connects them to Decisions, although a decision inbox exists (`apps/api/src/modules/delivery/delivery.decision-inbox.ts`, default status `proposed`).

The owner asked how decisions can complement documentation, including decisions that override earlier ones.

## Decision

- A generated view, **Undecided**, per Project: every Business Rule with status `undefined`, every `openQuestions` item, and every "Questions for a person" item from a documentation report (D11), each with its page and source.
- One action on each item, "Propose a decision", creates a Decision with status `proposed`, the title and context of `guidance/agent-text.md` §7, and a reference `governs` to the rule's Software Entity. It appears in the decision inbox.
- When the Decision is accepted, the page is marked stale (the existing staleness on Decision change). The next write sets the rule's status to `specified` and names the Decision. The rule is then no longer listed.
- When a later Decision supersedes it, the existing mechanism marks the page stale again; the page then names the new Decision. This is how an overriding decision reaches the documentation.
- A Business Rule page with status `specified` must name a Decision (definitions plan D02); `missingDocsFields` (D07) reports it otherwise.

## Why

The most valuable thing documentation can tell an owner is not what the code does but where it does something no one chose. Turning each into a Decision makes the owner's answer permanent and visible on the page.

## Rejected

- Creating Decisions automatically for every open question: the inbox would fill with questions nobody asked to answer.
- A separate "questions" entity: a proposed Decision already is a question with a place to record the answer.
