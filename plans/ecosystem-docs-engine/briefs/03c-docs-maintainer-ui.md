# Phase 3c: Maintainer UI for bulk archive, restore and delete of docs pages

Role: implementer (UI). Model: Gemini Neon xhigh. Owns: maintainer docs views under `src/features/docs/**` (find the maintainer page list; create `docs-bulk-actions.tsx` if none), the matching `src/app/**/docs/**` route or server action files, and tests next to each.

## Behaviour (D06)
- Maintainers (same permission the API checks) see a page list with checkboxes, a "Show archived" filter (uses `includeArchived=true`), and actions Archive, Restore, Delete permanently. Readers never see these controls.
- Calls the Phase 3a endpoints `POST /docs/pages/archive|restore|delete` through the existing SDK/API client pattern the app uses; at most 100 ids per call (batch larger selections).
- Delete permanently opens a confirmation that names the count and says it cannot be undone; sends `confirm: true` only after the user confirms.
- Shows per-page results from `{ updated, missing }`; archived rows are marked.
- Accessible: real checkboxes with labels, keyboard reachable, focus returns after the dialog.

## Rules
No new dependencies. No `next build`. Do not touch `apps/api/**`, `cli/**`, `sdk/**`, `mcp/**`, the Phase 6 export files (`docs-markdown.ts`, markdown and llms routes).

## Done when
Tests: controls hidden for readers, batching over 100, confirm flow, result rendering. `pnpm vitest run src/features/docs` passes; typecheck clean in Owns files.
