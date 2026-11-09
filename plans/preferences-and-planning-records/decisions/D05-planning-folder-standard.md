---
id: D05
status: proposed
date: 2026-11-09
---

# D05: Planning folder standard as an authorized fallback

## Context

Plans are written into the repository when 876 is unreachable (today: the Netlify quota hold) or when a project wants them there. PRs #62 and #78 moved delivery tracking out of the repository into Projects, so folders must not become a parallel store. Models produce different layouts and phase ids (M1, A1, AA1, MA1). The user likes the `plans/agent-delegation` layout, and the Codex draft converged on it too, after first proposing `.876/work/`.

## Decision

- Root `plans/<slug>/` (preference `planning.repoFolder`). `runs/` is rejected because a plan spans Runs and the name collides with the entity. `.876/work/` is rejected because the existing convention is `plans/`.
- Layout: `plan.md`, `manifest.json`, `briefs/` (`00-shared-rules.md`, `NN-slug.md`, child briefs `NNa-slug.md`), `reports/` (`<brief>-report.md`), `decisions/` (`Dnn-slug.md`). Optional: `research/`, `guidance/`, `verification/`, `references/`, `tools/`, plus anything the orchestrator needs. No `phases/` folder.
- Numbering: two-digit numeric by default (alphabetic configurable), never mixed within a folder. Display names "Phase N".
- `planning.repoStorage`: `ask` (default) | `during-work` | `permanent` | `never`. User and repository instructions win. Cleanup happens only with the user's go, in a separate PR.
- Native records stay authoritative. The folder is a fallback and interchange format that is imported idempotently.

## Why

A fixed shape makes import mechanical and keeps plans comparable across agents, without reversing the move of tracking into Projects.
