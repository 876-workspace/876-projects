# Write the Console adaptive layer guide

Phase 10 · Issue CON-157 · Plan `plans/adaptive-console/plan.md` · Depends on Phases 1–9 merged into `feat/adaptive-console` and that branch merged to `main`.

This phase is not for Duet. The orchestrator launches a documentation worker through `eight76 delegate` (Gemini Neon or Hydrogen) after the code is on `main`. The worker reads the merged code, not this plan, and publishes pages with the `docs.write` workflow to the Console project in 876 Projects. No docs files go into the repository (repository rule: docs live only in 876 Projects).

## Pages

| Page | Content |
| --- | --- |
| Adaptive layer overview | what it is, the three levels (primitives, adaptive components, page patterns), where code lives (`design-system/adaptive/`), the rule that pages declare what they have and components decide how it looks |
| Environment | size classes and breakpoints, server hint and cookie, input and display mode, performance tier and the Reduce visual effects setting, `useSizeClass` and container queries; when to use which |
| Overlays | intents and their presentation per size class, ids, back closes overlays, how to add an overlay |
| Actions and page header | `PageAction` fields, placement table, command registry, the `⋯` menu groups and icons |
| Phone shell | the top bar slots, the seven configurations and the parent-back rule, `PageChrome`, the status slot, dock and More, document scroll, safe areas |
| Lists | `ResourceList` parts, phone row definitions, loading on scroll, back restore, Filter and Display |
| Record pages | `RecordDetail` parts, hero, quick actions, sticky tabs, record actions |
| Adding a page | the per-page playbook with one complete list page and one record page as examples copied from merged code |
| Tokens and redesign | which tokens control layout, spacing, surfaces and motion; how a redesign changes tokens and primitives without touching pages; what 876 Projects can copy (PROJ-869) |
| PWA and performance | install hint, update prompt, offline banner, web vitals route and payload, budgets |

Each page: short, examples from the real code with file paths, no plan history, no Issue keys except PROJ-869 and INV-548 where they explain a boundary.

## Deliverables

Published pages listed in `plans/adaptive-console/reports/10-documentation.md` with their 876 Projects links; `docs.check` passes for the Console paths changed by Phases 1–9.
