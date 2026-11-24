# What our reference documentation still lacks beside Stripe

## Goal
A component-by-component gap list between Stripe's current API and Node.js SDK references and the 876 reader, and which open source pieces to use. Report: `plans/software-understanding/research/reference-documentation-components.md`.

## Context
Our reader is in `src/features/docs/` and tags are in `sdk/src/docs-markdoc/schema.ts` (28 tags, Markdoc, no MDX: that choice is settled). Collectors for OpenAPI, TypeDoc, schemas, errors and MCP tools are in `mcp/src/docs-collectors.ts`. Earlier Stripe research is in `/root/projects/876/.projects-source/e3819721b0e370ad75343db71631cb0db321a6d4/plans/stripe-style-documentation/research/`; update it, do not repeat it.

## Work
1. From https://docs.stripe.com/api/customers/update, /api/customers/create, /api/payment_methods, https://docs.stripe.com/js, the stripe-node repository and one Stripe mobile SDK reference: list every component (sidebar, section picker on phones, method and path, parameter row, required and conditional badges, expandable child parameters, "More parameters", returns, code panel with language picker, copy, open, ask AI, response panel with hover links, copy for LLM, view as Markdown, endpoints and events tabs, preview labels, anchors, search, settings). For each: our matching component (path) as matches, partial or missing, and the exact gap.
2. Phone layout in the same way.
3. How the Stripe SDK types and reference text come from one specification, from public evidence (stripe/openapi, stripe-node). What is not public?
4. For Fumadocs (core, ui, openapi, typescript), Scalar, Redoc, TypeDoc, API Extractor, Shiki, Expressive Code, Hey API and Zod to OpenAPI: license from its own LICENSE file, usable without owning our routing and storage (yes, no, how), server rendered (yes, no), last release. Recommend use, copy the idea, or skip.
5. How to put a description and an example on every Zod field so OpenAPI, SDK types and docs share it. Read `apps/billing-api/src/http/openapi/registry.ts`, `apps/billing-api/contracts/v1/openapi.json` and `packages/billing/src/types` in the monorepo, where 3 of 20,826 property entries have a description. Propose the smallest mechanism and a check that fails when a new public field has none.
6. End with a ranked table: gap | effort small, medium, large | depends on content or on the reader | include now, later or drop.
