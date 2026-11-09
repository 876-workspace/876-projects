# Chunk 08c — Remove old API routes; docs and scripts sweep

Parent brief: `briefs/08-remove-superseded-delegation.md` — implement **"API"**, **"Web"** and **"Docs and scripts"** only.
Depends on: 08b.

Files you own: `apps/api/src/modules/delivery/**`, `apps/api/prisma/schema/delivery.prisma` (comments only), `apps/api/src/http/errors.ts`, `src/**` (only if something still uses removed SDK methods), docs, scripts, `.agents/**` mentions.

Done when: the dispatch/prepare/claim services and routes are gone; tables untouched with the comment the brief gives; the final grep in the brief returns nothing except migrations and history.

Tests to run: API delivery unit tests (`pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__`), `pnpm test:api:delivery-db`.
Report: `reports/08c-remove-api-docs-report.md`
