---
id: D03
status: proposed
date: 2026-11-09
---

# D03: Compact settings at startup, detailed requirements at the operation boundary

## Context

The user wants agents to know early whether the project uses milestones, cycles, the live view and which models are allowed. The Codex draft warned against pushing every preference and template into every prompt. The MCP already calls `guidance_resolve` at startup and picks up published changes within 60 s.

## Decision

- `guidance_resolve` returns agent-visible effective preferences. The MCP prints them as one compact line at startup.
- Detailed contracts arrive only when the agent creates that artifact: brief contract in `briefs_create`/`brief_context`, report findings in `execution_report_submit`, plan contract in `plan_create`, target guidance in `delegate`.
- `preferences_resolve` exists for inspection (full profile only).
- A preference write advances the org `GuidanceVersion`, so MCPs announce the change. The daemon caches the last resolve for offline use. Settings are never synced into repository or harness files.

## Why

This keeps the startup cost to one line and adds no new sync engine. Small workers get detailed requirements exactly when they need them.
