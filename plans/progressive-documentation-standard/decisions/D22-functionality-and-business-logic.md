---
id: D22
status: accepted
date: 2026-11-13
---

# D22: Documentation separates what the software does from the rules it follows and from how it is built

## Context

The owner (2026-11-13) wants to "distinguish a bit between business logic and application functionality", and asks how a word processor would document Bold, Italic and Underline if it were built from day one with agents.

The Software map has the kinds for this (Software Feature, Business Rule, Workflow, Subsystem), but nothing states the distinction as a rule, so an agent can describe a formatting rule inside a feature page, or a feature inside a subsystem page.

## Decision

Three questions, three kinds of statement, each with one home:

| Question | Called | Home | Test |
| -------- | ------ | ---- | ---- |
| What can someone do with it, and what happens when they do? | **Functionality** | Software Feature page (and UI Surface page for the screen) | A user or caller can observe it without knowing a rule exists |
| What decides the outcome, that a person could have decided differently? | **Business logic** | Business Rule page, one per rule | Change the rule and the feature still exists, but its outcome differs |
| What machinery makes it happen? | **Mechanism** | Subsystem, Workflow, Data Model and interface pages | Replace the mechanism and neither the feature nor the rule changes |

- A feature page states functionality, **names** each rule in one sentence with a link, and names the mechanism with a link. It never contains a rule's formula or a mechanism's steps.
- A Business Rule covers product rules as well as commercial ones. "What happens when part of the selection is already bold" is a rule exactly as "how a late fee is calculated" is: a person could have decided it differently.
- Features that share a mechanism each get their own short page and link to the same Subsystem. The mechanism is written once.
- The worked example for Bold, Italic and Underline is in `guidance/documentation-standard.md` §8 and is shown to agents in the guide.

## Why

The owner wants to know what the software does without reading code. Keeping rules out of mechanism pages is what lets a non-developer read a rule, and keeping mechanism out of feature pages is what keeps a feature page short.

## Rejected

- Two rule kinds (business and product): the test is the same, and an agent would have to guess which one a rule is.
- Documenting Bold, Italic and Underline as one "Character formatting" feature: each passes the feature test on its own (D03); what they share is the mechanism.
