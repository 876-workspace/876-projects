---
id: D12
status: proposed
date: 2026-11-09
---

# D12: Archive repository instructions and skills in 876 now; deliver and sync later

## Context

The user wants each project's CLAUDE.md, AGENTS.md, GEMINI.md, rules and skills saved in 876 now, so cloud agents can use them later. PR #99 (PROJ-173) added the `skill` kind, project scope, `sourceMode: mirrored` and source repository/path/revision/checksum columns. No importer exists. Delivering mirrored copies to an agent that also reads the real files would duplicate instructions.

## Decision

- In this run, one small phase adds `eight76 guidance import-repo`. It reads instruction files, `.agents/rules/*` and `.agents/skills/*` at `HEAD`, secret-scans them, and upserts project-scope guidance with `sourceMode: 'mirrored'` and source metadata. Re-runs update changed files only.
- The resolver **does not deliver** `mirrored` artifacts to agents. They are an archive, visible in the project's Guidance page with their source.
- A later run (separate plan) adds delivery to cloud agents without a checkout, two-way sync, drift alerts, skill installation and a marketplace.

## Why

Capturing the files now is cheap because the storage exists. Delivery and sync raise source-of-truth questions that deserve their own plan.
