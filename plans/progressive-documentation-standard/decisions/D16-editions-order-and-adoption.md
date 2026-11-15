---
id: D16
status: accepted
date: 2026-11-13
---

# D16: Shared between editions; built after the definitions plan; adopted on 876's own Projects

## Context

The owner: Progressive Docs "will be offered in both Projects Cloud and Projects Community". Edition placement is recorded in `docs/architecture/editions-feature-map.md` and `sdk/src/product/editions.ts`.

This plan builds on `plans/software-definitions-and-planning-defaults` (PROJ-184), which changes the same SDK files: kinds and families, `DOCS_UNIT_ENTITY_SHAPE`, Product Areas from a module catalog, cross-Project relations, the "Why it is this way" panel, the walkthrough section of reports, and the `statistics` generator. That plan in turn starts after the monorepo plan `product-sdks-and-operator-scope`.

## Decision

- Everything in this plan is **shared**: definitions, templates, the four page kinds, depth and gate preferences, field checks, the `typedoc` and `schema` generators, `docs_gaps`, documentation Runs, and the System map, What changed, Undecided, Coverage and Glossary views.
- Nothing is Cloud-only. 876's organization gets `extensive` and `all` by setting two preferences.
- Order: monorepo plan, then the definitions plan, then this plan. This plan's Phase 0 starts when the definitions plan's Phases 1–9 are merged; its Phase 11 additionally needs the definitions plan's Phase 10.
- The decisions here do not restate the definitions plan. They cite it as "definitions plan Dnn".
- The last phase is **adoption**, not construction: the first map for each of 876's Projects, then documentation Runs for the areas the owner names, at depth `extensive`. It is how the plan is proven: the owner reads the result and says whether he understands what he is building.
- Briefs are written now, at the owner's request (2026-11-13), against `main` at `c7b2d1d9`. Each brief lists under "Confirm first" what the definitions plan or an earlier phase may have moved; the orchestrator checks those points before launch and corrects the brief.

## Why

The enhancements are a product capability for every organization. 876 is the first customer, and its ecosystem is the test.

## Rejected

- Merging this plan into the definitions plan: that plan has its own outcome (terms and planning records) and is already tracked; this one is a larger, later delivery with its own acceptance.

## Amendments

- 2026-11-14: order and first areas changed by [D33](D33-visible-fixes-first-proj-first.md). Wave 0 (Phases 14–17) runs first; adoption is split into 11a (PROJ, after Phases 1–4) and 11b (CLOUD, INV, CONS, with the old preconditions). The first areas the owner reads are PROJ's. Everything added on 2026-11-14 (D27–D33) is also shared between editions. Where each page is written is decided by [D30](D30-a-page-lives-where-its-code-lives.md): Cloud pages from the 876 monorepo into `CLOUD`, Community pages from this repository into `PROJ`.
