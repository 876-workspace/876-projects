# Rule reconciliation policy (Phase 13 decisions)

Written by the orchestrator, 2026-11-15. Applies to every row of `reports/13-rule-drift-report.md`. A worker applies
these rules to its rows and records the answer; it does not invent new categories or write rule text.

Decisions, one per file path:

1. **share-all** — `both-identical`, and the content is not about one product's paths. Becomes an organization rule
   (`applicability.projects` empty = all). Source text: either copy.
2. **share-platform** — `monorepo-only` and about platform services (Core, Billing, Storage, data protection, shared
   UI). Becomes an organization rule limited to the monorepo repository and the Projects that own those services
   (name them using the Project keys in `reports/02-projects-and-units-report.md`).
3. **local-both** — `both-different` only because each repository names its own product, paths or examples
   (Invoice/Console vs Projects, `apps/<app>/src` vs `src`, `src/server` vs `apps/api`). Stays a repository's own file
   in each; not shared. If more than half of the text is common and product-neutral, add `extract: <slug>` with one
   line saying what the product-neutral rule would contain.
4. **fix-then-share** — `both-different` or identical, but one copy has a defect (broken table, typo, dangling link,
   wrong deployment target, stale path, leftover examples from another product). Name each defect to fix. After the
   fix it is share-all or local-both: say which.
5. **retire** — nothing in either repository uses it (for example the Convex skills). Names the evidence.
6. **local-monorepo** — `monorepo-only` and about one monorepo product (Invoice, Console, Enterprise). Stays there.
7. **community-only** — stays in Community, not shared unless a follow-up says so.

Every row ends with: decision, applies to (Project keys and repository names), defects to fix (or "none"), and one
sentence of reason. Precedence stays: the repository's own instructions win over organization rules.
