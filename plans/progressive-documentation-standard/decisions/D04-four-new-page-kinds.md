---
id: D04
status: accepted
date: 2026-11-13
---

# D04: Four new page kinds; changelog and glossary are generated views

## Context

The owner: "there must be more that I'm not thinking of: features, subsystems, modules, what else?" Checked against the twenty-one page kinds and the fifteen entity kinds:

| Missing | Evidence |
| ------- | -------- |
| A page for a screen | The entity kind `ui-surface` exists; no page kind describes one |
| A page for who can do what | No page kind; permission files fall under the `business-rule` rule's path pattern |
| A page for running a service | The mode `runbook` exists; only `job` uses it. Deployment files are skipped (`infrastructure` in `ENTITY_MAPPING`) |
| A first-task tutorial | The mode `tutorial` exists; no page kind uses it. `overview.quickstart` is one undescribed string |
| A changelog | The archetypes list "Changelog" and "Release notes" as categories; nothing produces them |
| A glossary | `concept` pages exist; nothing lists them |

## Decision

Add four page kinds, with the templates in `guidance/documentation-standard.md` §6.4–6.7:

| Kind | Mode | Entity |
| ---- | ---- | ------ |
| `ui-surface` | `explanation` | creates `ui-surface` |
| `permissions` | `reference` | attaches to the owner |
| `runbook` | `runbook` | attaches to the owner |
| `quickstart` | `tutorial` | attaches to the owner |

- With `metric` and `analytics-report` from the definitions plan (its D09), `DOCS_UNIT_KINDS` has twenty-seven kinds.
- Changelog and glossary are **views** the reader generates (D13). No agent writes them and they have no template.
- No kind is added for tests, dependencies, environments or releases: tests are evidence (Verification), dependencies are relations, environments are part of a runbook, releases are Runs.
- The rows for the four kinds are added to `DOCS_UNIT_ENTITY_SHAPE` (definitions plan D04).

## Why

Each added kind fills a slot that already exists in the model (an entity kind or a mode with no page). Each has one clear trigger in the docs rules (D06).

## Rejected

- A `changelog` page kind: an agent would have to remember to append to it; a view over Runs cannot be forgotten.
- A `screen` kind separate from `ui-surface`: the entity kind already has the name.
