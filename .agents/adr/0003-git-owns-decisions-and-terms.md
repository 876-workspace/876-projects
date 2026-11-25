---
status: accepted
category: architecture
---

# Decisions and glossaries live in Git and are copied one way

Agents need decisions and terms without a network call, and Invoice must keep them when it gets its own repository. Files in `.agents/adr/` and `GLOSSARY.md` are the source, and Projects shows a read-only copy synced by `eight76 knowledge sync`. Two-way editing would drift.

## Considered options

- Two-way editing between Projects and Git — the two sides would drift.
