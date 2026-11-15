---
id: D10
status: accepted
date: 2026-11-15
---

# D10: A Project per service, product and shared library; an SDK lives with what it is a client of

## Context

The user asked whether SDKs should be Projects, like the Vercel AI SDK, the Anthropic SDK or MCP, and wants services
such as Work formalised as their own entities. The monorepo already distinguishes capability SDKs (client of one
service) from product SDKs (client of one product's API) (`876/plans/product-sdks-and-operator-scope/decisions/D01`).

## Decision

- Every **service** gets a Project: Core, Billing, Documents, Work, Time, CRM, Communications, Storage, Widgets,
  Personalization. Its capability SDK is a release unit **in that Project**.
- Every **product** has a Project: Invoice, Console, Enterprise, Account site, Projects Community, Projects Cloud. Its
  product SDK is a release unit in that Project.
- A **shared library with no service** that many products import and that has its own consumers gets a Project:
  876 UI. Foundations owned by Core (`@876/core`, `@876/account`, `@876/platform`, `@876/server`, `@876/telemetry`,
  `@876/data-protection`) are units in Core.
- Each SDK is a first-class unit: its own version line, changelog, release notes, consumer list and docs pages.
- Cross-Project use is a Software relation (`consumes`/`uses`, `toProject`). When a producer releases, Projects opens an
  **adoption Issue** in each consumer Project (title: "Adopt `@876/billing` 0.3.1"), carrying the changelog lines. The
  consumer decides when.
- The table in plan §5 is the initial list. Phase 02 creates it.

## Why

A capability SDK changes in the same change as its service; separate Projects would split every feature into two
Issues and two plans. The SDK still gets everything that makes it a product (versions, notes, consumers). The Vercel AI
SDK comparison fits `@876/ui` and `@876/core`, which have no single service behind them, and they get the same
treatment.

## Reversal

If an SDK gains a separate team or roadmap, move its Software entity and `ReleaseUnit` to a new Project; history moves
with the unit.
