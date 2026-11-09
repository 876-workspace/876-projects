---
id: D04
status: accepted
amended-by: D15 (model guidance is Cloud-only; three levels; naming)
date: 2026-11-09
---

# D04: Guidance can target models and families, including delegation targets

## Context

The user wants model-specific instructions (Gemini Flash needs small, detailed briefs) to reach orchestrators and workers when relevant, through a universal model identity, without a separate lookup and without an error when no guidance exists. The AI catalog already resolves raw model strings to `AiModel.key` and `family`, and guidance applicability already filters by `harnesses`.

## Decision

- Guidance applicability gains `models` (catalog keys) and `modelFamilies`.
- The resolver matches the caller's Execution model and harness, as it already does for harness.
- `guidance_resolve` accepts `targets: [{ harness?, model?, profile? }]` and returns, per target, the resolved identity (or `null` with warning `model-unresolved`) and its applicable guidance (possibly empty).
- `delegate` resolves its target the same way and appends that guidance to the worker prompt, so it is never fetched separately.

## Why

This reuses the catalog identity instead of reworking it, as the user asked. Server-side matching means agents do not need to know that model guidance exists, and an empty result is a normal answer.
