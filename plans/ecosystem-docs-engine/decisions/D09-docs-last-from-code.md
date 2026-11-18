---
id: D09
status: accepted
date: 2026-11-18
---

# D09: Docs come last and are written from the code

## Context

The owner does not want the docs writer to restate the plan's architecture; docs must describe what was built.

## Decision

The final phase of every plan is the docs phase. The Gemini writer reads the merged code first, then the plan only for names and decisions, writes Stripe-formula pages, uploads them with docs.write, and the plan folder is then removed by finalize. This is stated by editing the existing planning-folder and progressive-docs guidance, not by adding guides.

## Why

Docs match the code; no new guidance to keep in sync.

## Rejected

Docs per phase during implementation (rewritten as code changes).

## Consequences

Phase 1 edits the guidance; Phase 9 applies it to this plan.
