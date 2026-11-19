---
id: D04
status: accepted
date: 2026-11-18
---

# D04: Four documentation layers per project

## Context

Stripe publishes usage docs only. The owner, a junior developer building the system, also needs technical detail where it matters.

## Decision

Each project's docs have Guides, Reference, Internals and Operations. Internals reuse reference formulas: an entity is shown like an API object, an internal function like a method, a lifecycle as a state page with transitions, a rule as a rule block. Reference pages end with an 'Under the hood' block; Internals pages list 'Used by'. A reader switch 'Using it / How it's built' shows or hides internals. Internals are required where D11 (risk-based requirements) says so: money, auth, stored data, async, state, cross-service calls.

## Why

One visual system for usage and technical depth; technical detail stays out of the way until opened.

## Rejected

A separate technical wiki (two places to look); technical detail mixed into guides (noise for usage readers).

## Consequences

Phase 5 adds the layers and toggle; Phase 6 generates entity pages.
