---
id: D05
status: proposed
date: 2026-11-16
---

# D05: Every template field belongs to one of three tiers, declared in the template

## Context

Readers see raw internal content: `path#symbol` source columns, `enforcedAt` file lists, permission keys (`module:delivery`, `permission:delivery.view`, `feature:projects-agents`), `unit:` keys, `humanizeFieldName` labels ("Enforced at", "Thrown by", "Failure behaviour"), and `z.strictObject(...)` in prose (screenshots; report C §4.3). Some of these facts matter to maintainers and agents. They do not belong in the reading flow. Codex: "Those are valuable facts and must not be lost."

## Decision

Each field in `DOCS_TEMPLATES` declares a `tier`:

| Tier | Where it shows | Examples |
| ---- | -------------- | -------- |
| `reader` | The article | title, summary, purpose, rule, steps, params, responses, errors, cases, what the user sees, what can go wrong |
| `detail` | A collapsed "How it's built" block at the end of the article, closed by default, for everyone | sources, entry-point sources, `enforcedAt`, `thrownBy`, formula as code, permission keys, data flow, implementing modules |
| `maintainer` | Maintain and the maintainer view only | `openQuestions`, `notEnforced`, rule status, confidence, `possiblyStale`, coverage, approval |

- The reader renders fields only by tier. No component decides by field name.
- Permission keys get a readable sentence in the reader tier (`auth` and `permissions` text, for example "Requires a signed-in member with permission to view delivery"). The keys move to `detail`.
- `summary` is rendered as the one-sentence subtitle under the title, Stripe's lede. The suppression when `purpose` exists is removed. `purpose` stays the body's opening, and PD-D32 prevents repeats.
- Field labels shown to readers come from a `label` on the field in the template ("Where it's checked", not `enforcedAt`). `humanizeFieldName` is used only as a fallback for unlabelled custom fields.
- Unresolved `unit:` and entity keys always render as links to the page, or as the entity's name, never as raw keys.

## Why

The facts stay. Only their place changes, and the place is data, so every page kind follows the same rule and a new kind cannot leak by accident.
