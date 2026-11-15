# Phase 17: split readiness (read-only)

**Worker:** Argon high. **Repositories:** both, read only. **Output:** the report only. Decision D16.

## For every app and package in the monorepo

| Column               | How                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------- |
| unit                 | package name                                                                                 |
| consumers            | workspaces that import it (from `package.json` and import statements)                        |
| imports into others  | non-public paths imported from it (`@876/x/src/...`, deep imports) — each is a split blocker |
| env/secrets          | env var names it reads (names only)                                                          |
| database             | Prisma schema it owns, if any                                                                |
| deploy               | Netlify/Vercel config, cron, functions                                                       |
| shared rules         | `.agents/rules` files that mention it                                                        |
| tests needing others | test files importing other workspaces' internals                                             |
| size                 | files, lines, `node_modules`-free size                                                       |
| readiness            | ready / blocked (list blockers)                                                              |

## Then

1. Recommended Stage 3 order (products first) with the blockers each must clear.
2. Stage 0 options for AI tools: the `git sparse-checkout set` path list per product (Invoice, Console, Projects Cloud),
   and the splitsh-lite command per mirror (`splitsh-lite --prefix=apps/invoice --prefix=packages/invoice …`), with the
   resulting size.
3. The `@876/ui` → domain imports (D18) with a proposed destination per symbol.

Do not change anything.
