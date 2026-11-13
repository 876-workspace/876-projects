---
id: D08
status: accepted
date: 2026-11-13
---

# D08: One preference decides whether missing documentation blocks completion

## Context

Whether a Run can complete with documentation missing is a boolean on the development policy: `docsTier1Gate` (`sdk/src/types.ts`; `apps/api/src/modules/delivery/delivery.policy-snapshot.ts`; read in `delivery.completion.ts`). The code defaults it to `false`. The architecture document says the gate is "on by default" (`docs/architecture/projects-progressive-documentation.md`). It covers contract-tier requirements only. The preferences plan listed folding the development policy into the preference catalog as follow-up work.

## Decision

- New preference `docs.gate`: `off` (default), `contracts`, `all`. Text in `guidance/agent-text.md` §1.
  - `contracts`: a Run cannot complete successfully while a contract-tier requirement is open.
  - `all`: nor while a behaviour-tier requirement is open without a recorded no-impact reason.
  - `off`: documentation never blocks.
- `docsTier1Gate` is removed from the development policy, its schema, its snapshot and its tools. Stored `true` becomes `docs.gate: contracts` at organization scope by a data migration; stored `false` needs no row, because `off` is the default. No alias remains.
- Failed, cancelled and interrupted Runs still terminate regardless of the gate, as today.
- Depth (D06) decides which requirements exist; the gate decides whether open ones block. At depth `basic` there are no contract-tier requirements, so `contracts` blocks nothing.

## The default

`off`, which is what the code does today. Requirements are still computed and shown at every step (D20); they only block when an organization chooses.

## Why

Depth and gate are the two questions an organization asks about documentation: how much, and how strictly. They belong beside each other in preferences, not in two systems.

## Rejected

- Keeping the boolean and adding a second for behaviour-tier: two booleans with one invalid combination.

## Amendments

- 2026-11-13: the default is `off`. The owner does not want 876 to force a way of working (D17). An organization that wants documentation to block sets `contracts` or `all`; 876's own organization sets `all`. The architecture document is corrected to say the gate is off unless an organization turns it on.
