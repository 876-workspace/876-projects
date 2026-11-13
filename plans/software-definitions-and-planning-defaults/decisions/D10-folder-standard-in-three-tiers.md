---
id: D10
status: accepted
date: 2026-11-13
---

# D10: The planning folder has three tiers, and each optional folder has a stated condition

Amends D05 of `plans/preferences-and-planning-records` (the layout line and the list of optional folders). Everything else in that decision stands.

## Context

The owner's standard layout (2026-11-13) is `plan.md`, `runbook.md`, `decisions/`, `guidance/`, `briefs/`, `reports/`, and optional `research/`, `verification/`, `references/`, `tools/`. The owner observes that most people will use only decisions, reports and briefs, and that guidance and research are sometimes unnecessary context.

Agents are told only the file naming today (`preferences/phase-naming` in `sdk/src/guidance/seed.ts`: "phase files are NN-slug.md…"). No guidance text describes the layout or says when a folder is needed. In the monorepo an agent put a plan under `docs/` for that reason.

## Decision

Three tiers:

| Tier | Files | Written when |
| ---- | ----- | ------------ |
| Always | `plan.md`, `decisions/`, `reports/` | the work has a Plan (non-trivial work). A solo agent writes one report. |
| Delegated | `briefs/` (with `00-shared-rules.md`), `runbook.md` | more than one agent does the work |
| When needed | `guidance/`, `research/`, `verification/`, `references/`, `tools/` | the folder's condition is true |

Conditions:

| Folder | Condition |
| ------ | --------- |
| `guidance/` | the work adds or changes text that an agent or a user reads word for word |
| `research/` | a Decision relies on something that is not in the repository |
| `verification/` | a check cannot be run by a command |
| `references/` | the work is easier to judge with a picture or third-party material |
| `tools/` | the orchestrator needs a script to run the delivery |

- No empty folders. No content in two files.
- Trivial work has no Plan and therefore no folder.
- `manifest.json` is written by the importer and never by hand.
- Context rule: a worker reads the shared rules and its own Brief. `research/`, `references/` and other Briefs are never worker reading. A fact a worker needs is written into its Brief.
- The layout and conditions are served to agents as the guide `projects/planning-folder` (`guidance/planning-records.md` §1), named from the orchestrator defaults and the Solo section of `projects/workflows`.

## Why

A fixed core keeps every plan comparable and importable. A stated condition per optional folder answers "do I need this?" without judgment, and the context rule answers the owner's concern that guidance and research bloat what workers read: they are records for people and for Docs, not worker input.

## Rejected

- Making every folder mandatory: produces empty folders and filler.
- Dropping the optional folders: the last three runs used all of them (`plans/agent-delegation`, `plans/preferences-and-planning-records`, and the monorepo's `plans/product-sdks-and-operator-scope`).

## Amendments

- 2026-11-13: the owner does not want 876 to force a way of working. The folder standard is the default for a repository and a user that have no planning layout of their own. Where the user's instructions or the repository already say where and how plans are kept, an agent follows that, and 876 records what it is given. The guide `projects/planning-folder` says so in its first paragraph.
