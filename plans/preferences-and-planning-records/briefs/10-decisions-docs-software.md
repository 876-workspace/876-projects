# Phase 10: Decisions in Progressive Docs and software understanding (index)

Wave 3. Depends on Phase 04 (accepted). Design: `plan.md` §6.3 ("Docs and software understanding"), D14.

## Goal

When a Decision changes meaning (superseded or rejected, or its text gets a new revision), the doc sections linked to it are marked possibly stale. `docs_check` tells agents which Decisions govern the paths they changed and which linked pages are now stale. Doc pages pick up `[[decision:…]]` mentions as links. Software entities list the Decisions that govern them.

## Decisions that apply

- **D14**: "Superseding or rejecting a decision marks linked doc pages stale, using existing Docs staleness … `docs_check` reports pages linked to decisions that changed since the page's last revision. … Deterministic consistency checks come first."
- **D06**: references use canonical ids; mentions are parsed with relation `governs` (Briefs, Plans) or `documents` (doc pages).

## Child briefs (all detail lives in them)

| Brief | File                                 | What                                                                 | Worker |
| ----- | ------------------------------------ | -------------------------------------------------------------------- | ------ |
| 10a   | `10a-decision-doc-staleness.md`      | Mark linked doc sections stale; mention sync for doc pages           | Gemini |
| 10b   | `10b-docs-check-and-entities.md`     | `docs_check` decision findings; software entity decisions read + MCP | Gemini |

Order: 10a → 10b.

## Done when (phase)

1. Superseding D02, which is linked to a doc page, marks that page's sections `possiblyStale`.
2. `docs_check` on a path governed by D03 lists D03.
3. The entity page API lists D03.
