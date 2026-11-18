---
id: D05
status: accepted
date: 2026-11-18
---

# D05: Scroll-spy and continuous reference reading

## Context

The reader marks the active sidebar item once on load and moves between references by full navigation.

## Decision

All pages get scroll-spy (sidebar and on-page contents follow the visible heading). API, SDK, CLI and MCP references get a continuous mode: adjacent sections load as the reader nears the end, the URL and sidebar follow the active section, and the sticky code panel shows that section's examples. Every section keeps its own canonical URL and renders alone for deep links, search and agents.

## Why

This is the Stripe reading experience the owner described; canonical URLs keep linking and retrieval simple.

## Rejected

One huge page per resource (slow, poor deep links); separate pages only (not the wanted feel).

## Consequences

Phase 4.
