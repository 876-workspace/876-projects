---
id: D16
status: accepted
date: 2026-11-13
---

# D16: Everything here is shared between editions; the monorepo half waits for the monorepo plan

## Context

Edition placement is recorded in `docs/architecture/editions-feature-map.md`, backed by `sdk/src/product/editions.ts`. Model guidance is Cloud-only; Progressive Docs, the Software map, preferences, Decisions and plan import are shared.

The monorepo is in the middle of `plans/product-sdks-and-operator-scope` (P1–P6, P9 and P10 done on 2026-11-13; P7 blocked on its D10; P8 and P11 not started). The owner: this work "will come after the implementation happening in 876 mono repo right now".

## Decision

- Every feature of this plan is **shared**: vocabulary, kinds, mapping tables, cross-Project relations, the planning folder guide, the preference default and the completeness preference, Plan documents, the "Why it is this way" panel, the walkthrough section, and the `metric` and `analytics-report` page kinds with their generator.
- Nothing is Cloud-only. Cloud gets them through the Community pin.
- The monorepo half is one phase (Phase 9): the registry export script for `docs_collect_reference` (generator `statistics`), passing each product's module catalog to `docs_init`, and the pin bump. It starts only when the monorepo runbook shows P11 `done`, because P11 changes `packages/console` and `packages/billing` registries that the export reads.
- Community phases 1–8 touch no file the monorepo plan touches. They may run before the monorepo plan ends, but by the owner's instruction they start after it. The runbook's first step is to re-read the monorepo's `plan.md` §5 (contracts) and `decisions/D13`–`D15` and to correct `guidance/definitions.md` §8 and D09 if a contract changed.
- This plan does not change the monorepo's own vocabulary or rules. It maps the monorepo's words onto the Software map (D03, D06, D08).

## Why

The definitions describe the monorepo as it will be after its plan, so they must be re-checked against the finished contracts, not the planned ones.

## Rejected

- A Cloud-only "product module" feature: any product can declare a module catalog; the mechanism is an input to `docs_init`.
