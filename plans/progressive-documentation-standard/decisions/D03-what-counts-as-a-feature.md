---
id: D03
status: accepted
date: 2026-11-13
---

# D03: A feature passes three tests: a name, an entry point, a result

## Context

The owner's examples: a change to Copy (Ctrl+C) in a word processor, and a change to Crop in an image editor. "The copy feature would be a documented feature in 876 Projects, and that is the level of documentation that I want."

The guide `projects/progressive-docs` says a feature is "something a user or system can do" and "One page per source file is wrong". It gives no test for how big a feature is, and nothing says where an option, a variation, the mechanism behind it or its screen goes. Two agents will cut the same code differently.

## Decision

A Software Feature is something a person would name and can start. It passes three tests:

1. **Name**: people who use the product have a word for it.
2. **Entry point**: there is at least one way to start it.
3. **Result**: something observable is different afterwards.

Placement rules:

| Found in the code | Goes |
| ----------------- | ---- |
| A choice inside the feature | `options` on the feature page |
| A named variation | `variants` on the feature page; its own feature only when it has its own entry point **and** its own rules |
| The machinery several features rely on | a Subsystem; the feature links to it |
| A sequence whose steps cross more than one part | a Workflow page |
| A policy or calculation | a Business Rule page |
| The screen | a UI Surface page |

- One page per feature; never one per function, file or button.
- The rules are served to agents in the guide (`guidance/documentation-standard.md` §7), with the Copy and Crop examples in the generated vocabulary document.
- A feature belongs to one Product Area. A feature that needs two areas is two features or belongs to the area where it starts.

## Why

"Name, entry point, result" is a test a person can apply to any product, from a word processor to an API, and it gives the same answer each time.

## Rejected

- Features by code size or by Issue: an Issue is work; one Issue can change three features or a third of one.
- A separate kind for sub-features: `parentEntityId` already allows a feature under a feature when a variant qualifies.
