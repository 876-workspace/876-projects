---
id: D14
status: proposed
date: 2026-11-09
---

# D14: Decisions feed Progressive Docs and software understanding

## Context

The user sees decisions as database entities that help software documentation and understanding, through the Progressive Docs engine (PR #94) and the software entity model. Both exist; neither knows about decisions.

## Decision

- `DecisionReference` targets include doc pages and sections and software entities (D06).
- Doc pages cite decisions with mentions or embedded blocks. Software entity pages list their governing decisions.
- Superseding or rejecting a decision marks linked doc pages stale, using existing Docs staleness, and lists linked briefs, issues and entities for review. Nothing is rewritten automatically.
- `docs_check` reports pages linked to decisions that changed since the page's last revision.
- Deterministic consistency checks come first (explicit `conflicts-with`, broken chains, missing targets). Optional AI contradiction review comes later and never runs automatically.

## Why

Decisions are the "why" behind the code and docs. Linking them keeps docs honest when architecture changes and lets anyone ask why something is the way it is.
