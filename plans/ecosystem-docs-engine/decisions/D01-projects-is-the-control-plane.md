---
id: D01
status: accepted
date: 2026-11-18
---

# D01: 876 Projects is the control plane

## Context

Agents in the 876 monorepo skip presence, the MCP and plan import because each repository's instructions act as their own authority, and repository text outranks 876 guidance.

## Decision

876 Projects owns plans, decisions, docs, guidance and agent lifecycle. Repositories hold code, local commands and a short bootstrap: the shared charter block and `.876/project.json`. Locked organization guidance is not overridden by repository workflow text; the user's own instructions still win.

## Why

One authority removes the drift between repositories. Selective retrieval through projects_context keeps context small.

## Rejected

Per-repo copies kept in sync by hand (they drifted within days); a separate config repository (one more thing to sync).

## Consequences

Phase 1 adds the manifest, the charter block, locked guidance and a parity check.
