---
status: accepted
category: architecture
---

# No documentation sites or docs folders live in codebases

A worker deployed a docs app as a public site, and agents copy `docs/` folders because they find them. Product and engineering documentation lives only in 876 Projects, with three Git-owned exceptions that sync one way: `.agents/adr/`, `GLOSSARY.md` and `GLOSSARY-MAP.md`.

## Considered options

- Keeping architecture contracts in the repository — they became 876 Projects Internals pages instead.
