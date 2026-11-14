---
id: D10
status: accepted
date: 2026-11-13
---

# D10: Every repository starts with the same first map

## Context

The owner: when an agent "drops into a new codebase", what it does "really should be standardized".

Today the guide says: when `docs_check` reports no profile or an empty map, run `docs_init` once; "Do not write prose during init." The result is entities and stub pages. Nothing says which generators to run, whether any overview is written, or what to report. A person opening Docs after `docs_init` sees a tree of empty pages.

## Decision

The first map is five fixed steps, done once per repository by the orchestrator or a solo agent:

1. **Detect**: the profile lists applications, services and packages from manifests.
2. **Map**: `docs_init`, passing the product modules a catalog declares. Entities and stub pages.
3. **Generate**: `docs_collect_reference` for every generator the repository can feed. Reference pages fill in without writing.
4. **Outline**: the `overview` page of each application, service and package, written from its manifest, README, route list and navigation only. This is the only prose of the first map.
5. **Report**: `docs_gaps` totals for the Project: mapped, outlined, stub.

- Features, workflows and rules are not written in the first map. They are written when their code changes (the progressive rule) or in a documentation Run (D11).
- After the first map every application, service and package is at entity depth `outline` and the reader has something true to show on day one.
- The steps are served in the guide (`guidance/agent-text.md` §2.4). No new tool: the steps use `docs_init`, `docs_collect_reference`, `docs_write` and `docs_gaps`.
- "Baseline" is not used as a term for this: `DocsBaseline` is an existing entity (a tagged set of page revisions).

## Why

A bounded, identical start that costs little (manifests and generators, one overview per container) and makes the documentation useful before the first change.

## Rejected

- Documenting the whole repository at the start: it is the opposite of progressive, it costs the most when the least is known, and rule 6 of the software vocabulary forbids it during ordinary work.
- Leaving overviews as stubs: the overview is the page an owner needs first, and its sources are the cheapest to read.
