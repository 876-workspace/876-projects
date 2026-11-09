---
id: D01
status: proposed
date: 2026-11-09
---

# D01: One home per preference shape

## Context

Settings already live in four places: `PreferenceValue` (typed, catalog empty), guidance artifacts of kind `preference`/`template`/`harness-guide` (prose, scoped, live-published), `ProjectDevelopmentPolicy` (typed project columns), and `Tenant.agentRoutingPolicy` (org JSON). The user wants many new settings, some of them choices (are milestones used, which models are allowed) and some of them wording (title style, brief sections).

## Decision

- A **choice** (enum, boolean, number, list of ids) is a typed catalog key in `sdk/src/preferences/definitions.ts`, stored in `PreferenceValue`.
- **Wording** (style, templates, harness notes, model notes) is a guidance artifact, scoped and locked like other guidance.
- `ProjectDevelopmentPolicy` and `agentRoutingPolicy` stay as they are in this run. New keys are never added to them. Folding them into the catalog is a separate Issue (clean cut).

## Why

Typed values can be validated, locked, enforced by the server and rendered as forms. Prose needs versioning, canary/stable and live pickup, which guidance already has. A third store would recreate the parallel models AGENTS.md forbids.

## Alternatives considered

- Everything as guidance text: rejected, because the server cannot enforce text (for example the model deny list).
- Everything typed: rejected, because templates and style are free text that organizations edit.
