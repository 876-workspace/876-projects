---
id: D07
status: proposed
date: 2026-11-16
amends: PD-D28
---

# D07: An API reference holds only what callers can call; web app routes and transports go elsewhere

## Context

PROJ's API reference lists Next.js routes that only the web app's own pages call (`GET /api/delivery/fleet`, a "Next.js BFF endpoint"), extension router mounts, and the MCP JSON-RPC handler ("MCP TOOLS/CALL"). Owner: "The MCP documentation down there is just no." PD-D28 says the Projects API reference is generated from the integration OpenAPI document. Because PD Phase 17 never ran, written `endpoint` pages took its place.

## Decision

- An `endpoint` page carries `audience: 'public' | 'internal'`. Placement is computed:
  - `public`: the API reference of its product. These are the integration API, and any service API another product calls through its SDK.
  - `internal`: the **For maintainers** set, group **Web app routes** (Next.js routes under `src/app/api/**`, server actions) or **Internal routes** (Express mounts not in the OpenAPI document).
- When `audience` is missing, the API computes it. A path under the web app's `src/app/api/**` source, or a page whose `path` starts with `/api/`, is `internal`. An operation present in the OpenAPI document is `public`. Anything else is `internal` and flagged in Maintain.
- **MCP**: the MCP tools reference (PD Phase 19's generator) is the only place MCP tools appear. A page that documents the MCP transport itself is placed in For maintainers.
- **Legacy pages that cover several operations** (one page for "Sign-in methods and OIDC sign-in endpoints"): when the page's structured fields list several method and path pairs, the menu shows one item per pair, each linking to an anchor on the same page. The stored page is unchanged.
- **A full-stack application has two kinds of documentation**, as Stripe pairs "Invoicing without code" with "Integrate with the API":
  - product documentation (Overview, Get started, Guides, Knowledge base, Configuration, Emails and messages);
  - an API reference, only when it exposes a contract other callers use.
  - Screens are `ui-surface` pages in Guides and Knowledge base. There is no "frontend reference".

## Why

A reader of an API reference is deciding what they can call. Internal routes there are noise at best and a false promise at worst. Generated reference from the contract is complete and correct (PD-D28). The written pages were a stopgap.
