---
id: D15
status: accepted
date: 2026-11-13
---

# D15: Every page shows how far it can be trusted

## Context

Progressive Docs stores what Stripe's documentation cannot offer: whether a page is still true. A page has a status (`stub`, `draft`, `verified`, `stale`), a confidence (`observed`, `inferred`), source anchors with hashes, and bindings with a freshness state (`sdk/src/types/software.ts`, `softwareFreshnessSchema`). Merge reconciliation verifies drafts against merged code (`apps/api/src/modules/docs/docs.reconcile.ts`).

A reader who does not read code has no other way to judge a page. Whether the reader shows these states prominently was not verified.

## Decision

- Every page has one trust line directly under its title, built from stored state, using the labels in `guidance/agent-text.md` §6:
  - verified: "Checked against the code on {date}";
  - draft: "Not yet checked against the code";
  - stale: "The code changed after this page was checked";
  - inferred: "Written from indirect evidence";
  - a rule with status `undefined`: "Nobody decided this".
- A field or section the page marks as unconfirmed is shown as such where it appears, not only at the top.
- The page lists its sources (path and symbol) as today.
- Nothing new is stored. This decision is about the reader.

## To confirm before the child brief

What `docs-shell.tsx`, `docs-sources.tsx` and `docs-unit-nav.tsx` already show for status, confidence and freshness. The brief adds only what is missing.

## Why

Documentation an owner cannot verify by reading code must say how it was verified. A wrong page that looks certain is worse than a stub.

## Rejected

- A numeric trust score: it hides which of the three facts (checked, changed, inferred) is the problem.
