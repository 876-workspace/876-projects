---
status: accepted
category: architecture
---

# Authored documentation uses Markdoc instead of MDX

Multi-tenant documentation is written by AI agents and stored in the database, so compiling it to JavaScript would run code. Authored sections use Markdoc with one allowlisted tag registry, validated on write and rendered by React components in the reader, while reference structure is generated from code contracts.

## Considered options

- Restricted MDX — needs a sandbox or a custom compiler that bans expressions, for little gain.
- Plain Markdown only — cannot express the Stripe-style components.
