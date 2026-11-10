---
id: D07
status: proposed
date: 2026-11-09
---

# D07: Brief size S/M/L, and chunks as child Briefs

## Context

`plans/agent-delegation` split phase briefs into "chunks" for Gemini Flash, which handles bounded units well but not long-horizon work. Plans label phases S/M/L. The user asked whether briefs should carry an S/M/L size and how to structure chunks. Revision 1 modelled chunks with `predecessorBriefId` + lineage `split`. That overloads the temporal lineage used for continuations and replacements, as the Codex draft's parent/child model makes clear.

## Decision

- `Brief.size`: `small | medium | large` (nullable column), set by the orchestrator against a written rubric (plan §6.6), and shown as an S/M/L badge.
- Size sets the default detail level: small ⇒ `exhaustive`; medium and large ⇒ `briefs.detailLevel` (default `detailed`).
- `delegation.briefSizeLimits` maps model selectors to the largest size taken. `delegate` refuses explicit targets below the brief's size and skips them when no target is given.
- A chunk is a **child Brief**: `parentBriefId`, `parentSections` (block ids of the cited parent sections), `position`. `kind` keeps meaning the type of work. Retries remain attempts on the same Brief.
- Phase progress derives from brief, execution and verification state. Phase acceptance is recorded separately by the orchestrator.
- Orchestrators pick targets first and split only when the target needs it.

## Why

Size is a fact routing and UI can use, and composition is a structure that does not collide with retry lineage. Neither needs a separate chunk entity.
