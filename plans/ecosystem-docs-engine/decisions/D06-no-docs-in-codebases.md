---
id: D06
status: accepted
date: 2026-11-18
---

# D06: No docs live in any codebase

## Context

A worker deployed `876/apps/docs` as a public site; agents copy the `docs/` folders as a convention.

## Decision

No standalone docs sites. `876/apps/docs`, `876/docs`, `876-projects/docs` and every `plans/` folder are removed after their content is rewritten by Gemini into 876 Projects docs for the owning application, or imported as plan records. Instruction files and `.agents/` stay. Maintainers can archive (reversible), restore and delete pages in bulk.

## Why

One place to read docs; nothing for agents to imitate.

## Rejected

Keeping architecture contracts in the repo (they become 876 Projects Internals pages instead).

## Consequences

Phase 3 adds bulk archive/delete; Phase 7 migrates and deletes.
