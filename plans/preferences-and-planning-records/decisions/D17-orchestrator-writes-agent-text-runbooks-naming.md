---
id: D17
status: accepted
date: 2026-11-09
decided-by: user
---

# D17: Orchestrator-written agent text, runbooks, shared rules and fixed naming

## Status

Accepted (user, 2026-11-09).

## Context

The user: "I don't want Gemini or Sonnet writing AI instructions or guidance text." "Every run must have a run book and shared rules too." "Did we settle and formalize the naming?" The user also wants the orchestrator defaults, for everyone using 876 Projects, to demand plans, briefs and decisions as detailed as `plans/agent-delegation`. Agent-delegation D18 already made the orchestrator write agent-facing text for that run.

## Decision

- **Agent-facing text** (MCP charter and defaults, guidance seeds, templates, preference texts, harness and model guides, tool and parameter descriptions, error messages, hook lines, notices) is written only by the orchestrator, in the run's `guidance/` folder, during Phase 00 or a review. Workers install it verbatim and use `TODO(guidance): <purpose>` for anything missing. The same rule becomes default orchestrator guidance for everyone (`guidance/orchestrator-defaults.md`).
- **Every delegated run has** `runbook.md` (who runs which brief on which model, order, parallelism, launch prompts, review protocol, status table, record ids) and `briefs/00-shared-rules.md`. The orchestrator defaults require both.
- **Naming** (formalized):
  - Folder `plans/<kebab-outcome>/`.
  - Phase briefs `NN-kebab-slug.md` (two digits) and child briefs `NN<letter>-kebab-slug.md`.
  - Reports `<brief file stem>-report.md`, decisions `Dnn-kebab-title.md`.
  - Display names "Phase 1", "Phase 1a", "D01". Never M1, A1, AA1 or MA1.
  - Branch `feature/<folder slug>`.
  - Commits `<type>(<scope>): <summary> (phase NN)`.
- **Decision files** use the structure of D15–D18: front matter `{ id, status, date, decided-by }`, then Status, Context, Decision, Rationale, Alternatives considered, Consequences.

## Rationale

Instructions written by weaker models drift and contradict each other. Runbooks and shared rules make a run resumable by anyone, and fixed names make import mechanical.

## Consequences

Workers that need missing text stop at a `TODO(guidance)` instead of improvising. Phase 03 seeds these texts as server guidance, so every 876 user gets them.
