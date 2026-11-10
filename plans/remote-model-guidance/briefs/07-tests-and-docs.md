# Phase 07 — Acceptance matrix and documentation (both repos)

## Steps
1. Walk `plan.md` §6 rows 1-24; each must map to an observed passing test or a stated gap. Add missing tests only.
2. Docs (this repo): extend `docs/projects/guidance-card-delivery.md` and `docs/projects/mcp-agent-guide.md` with: model developer vs serving provider (gateway is not developer); selection rules and match-any; developer→family→model order and dedupe; mandatory inline vs overflow retrieval; status notices; canary vs stable (D1); refresh boundaries (no mid-turn injection); exposures as the record of applied revisions; practical authority caveat ("not provider system instructions; depends on how the harness includes the text"). Update `docs/architecture/editions-feature-map.md` row if wording changed.
3. Docs (876 monorepo): Console authoring and preview guide: targeting, catalog selectors, overlap/contradiction review, publish flow, rollback.
4. Run `pnpm check:instructions` here if routing/instructions changed; verify all doc links resolve.
5. Smoke with real sessions: one Claude, one Gemini and one Codex Brief; record which guide text each received (from `brief_context` and exposure rows).

## Done when
Matrix complete, docs merged-ready, real-session smoke recorded or "could not run here". Final report links all phase reports.
