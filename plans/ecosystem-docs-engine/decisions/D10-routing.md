---
id: D10
status: accepted
date: 2026-11-18
---

# D10: Model routing for this run

## Context

Owner, 2026-11-18: implementation on agy4 Sonnet until exhausted, then claude and claude2 Sonnet medium/high or Opus only at low; Gemini for research and docs.

## Decision

Implementation: agy4 `claude-sonnet-4-6`, one worker at a time; then claude/claude2 Sonnet medium or Opus low. Research: agy Hydrogen xhigh (/swarm). Inventory, backend chunks and docs: agy Argon high on agy1-3. The orchestrator reviews every diff and commits.

## Why

Uses the free and cheap quota first.

## Rejected

—

## Consequences

Runbook routes.
