---
id: D13
status: proposed
date: 2026-11-16
---

# D13: No MDX; pages stay structured fields plus Markdown sections

## Context

The owner asked whether to switch to MDX "or if that would be too expensive". Codex suggested optional constrained MDX later. Report D and report C recommend against it. Stripe itself writes in Markdoc, which it built because content must not run code and must be validated (markdoc.dev: "does not allow mixing arbitrary code and content").

## Decision

- No MDX now or as part of this plan. Pages keep structured fields (the source of reference tables, checks and generated pages) and Markdown sections.
- If guides later need tabs, callouts or step blocks inside prose, they are added as a small, validated set of Markdoc-style tags parsed by the reader, never as executable components. That is a future decision with its own plan.

## Why

- MDX compiles content to JavaScript. Rendering agent-written MDX in a multi-tenant product means running untrusted code or sandboxing it.
- The defects the owner saw are naming, placement and instructions, which MDX does not fix.
- Migrating the writer, reader, storage and templates would take weeks.
