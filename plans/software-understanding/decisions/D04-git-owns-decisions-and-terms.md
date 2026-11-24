# Decisions and glossaries live in Git and are copied one way

Agents need them without a network call, and Invoice must keep them when it gets its own repository. Files in `.agents/adr/` and `GLOSSARY.md` are the source; Projects shows a read-only copy. Two-way editing would drift. This replaces the part of the 18 November rule that kept all decisions out of repositories; product documentation stays in Projects only.
