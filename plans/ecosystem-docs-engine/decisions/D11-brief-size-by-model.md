---
id: D11
status: accepted
date: 2026-11-18
---

# D11: Brief size follows the model

## Context

Gemini does well on small exact tasks and drifts on large ones; Claude and Codex handle full phases.

## Decision

Gemini workers get one small Brief per phase chunk: each step names the file and function, gives exact shapes and ends with a proving command. Claude and Codex workers get one full implementation Brief per phase.

## Why

Fewer partial results.

## Rejected

One Brief size for all.

## Consequences

All briefs in this plan.
