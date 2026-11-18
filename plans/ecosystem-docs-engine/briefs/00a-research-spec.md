# Phase 0a: Stripe page formulas and the Markdoc tag set (research)

Role: researcher. Model: Gemini Hydrogen xhigh. Owns: `plans/ecosystem-docs-engine/research/**` only. Changes no code.

## Objective
Produce one spec a builder can implement without further research: the exact page formulas and the Markdoc tag set for the 876 Projects docs reader.

## Binding decisions
- D03: Markdoc with an allowlisted tag registry; no MDX; reference structure comes from generated sources.
- D04: four layers per project: Guides, Reference, Internals, Operations. Internals reuse reference formulas (entity like an API object, internal function like a method, lifecycle as states + transitions, rule blocks, side effects, source links, decision links). "Under the hood" blocks and a "Using it / How it's built" switch.
- D05: scroll-spy everywhere; continuous reference mode for API, SDK, CLI, MCP references; canonical URL per section; sticky code panel follows the active section.

## Steps
1. Read the current reader first: `src/features/docs/**` and `src/app/(app)/projects/[projectId]/docs/**`, plus `sdk/src/docs-rules.ts` and `apps/api/src/modules/docs/docs.content-contracts.ts`. List page kinds and components that exist today.
2. Read the earlier decisions so you do not repeat them: `plans/stripe-style-documentation/decisions/*.md` and `plans/progressive-documentation-standard/decisions/*.md` (titles and Decision sections only).
3. Study Stripe: https://docs.stripe.com/api (Customers object, Create/Retrieve/Update/Delete/List, Errors, Pagination, Expanding), https://docs.stripe.com/js (Stripe.js reference, Elements), one guide (https://docs.stripe.com/payments/accept-a-payment), and https://docs.stripe.com/llms.txt. Record for each page type: the ordered sections, which column each lives in, what is collapsible, how nested attributes and code samples behave, how navigation groups items.
4. Check reuse: Markdoc (`@markdoc/markdoc`, React renderer), Fumadocs UI and headless OpenAPI, Scalar API reference. For each: license, bundle cost, whether it can render from our database records inside our existing DocsShell, and what we would reuse. Recommend one path.
5. Write the spec.

## Output
`plans/ecosystem-docs-engine/research/docs-engine-spec.md` with:
- Page formulas (ordered sections, columns, required/optional) for: API resource object, API method, SDK method, UI component, event/webhook, MCP tool, CLI command, guide, Internals entity, Internals function, lifecycle, business rule, Operations runbook, configuration reference, error catalogue.
- The Markdoc tag registry: each tag, its attributes with types, allowed children, and a 5-10 line example. Include at least: endpoint, method, attribute (nested), returns, code-tabs/code, callout, steps, tabs, entity, state-machine, transition, side-effects, rule, source, decision, sequence (diagram), under-the-hood.
- Reader behaviour for scroll-spy, continuous mode and the code panel, with the URL rules.
- Reuse recommendation with reasons.
- A gap table: what our reader has, what is missing, file it belongs in.
Keep it under 900 lines. Cite each Stripe observation with its URL. Mark anything inferred as inferred.
