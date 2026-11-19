# Phase 1: Every repository resolves the same project and policy

Role: implementer. Model: Claude Sonnet (full Brief). Owns: `cli/src/**` (doctor, guidance check, new `project-manifest.ts`), `mcp/src/**` (context resolution only), `apps/api/src/modules/guidance/**`, `sdk/src/guidance/resolver.ts`, `sdk/src/guidance/seed.ts` (enforcement fields only, never body text), new files `.876/project.json` in `/root/projects/876-projects`, `/root/projects/876` and `/root/projects/876-projects-mobile`, and tests next to each.

## Binding decisions
- D01: 876 Projects is the control plane; a repository holds only `.876/project.json` and the synced charter block. Locked organization guidance is not overridden by repository workflow text.
- D02 and D09: the planning-folder and progressive-docs guides are the convention; their wording is final (orchestrator-owned). You change enforcement, never text.

## Contracts
- `.876/project.json`: `{ "organization": "<org id>", "project": "<project key>", "profile": "standard-development" }`. Org id: `org_fa2cfb0bce834ae6a6537830159e5f14`. Projects: 876-projects → `PROJ`; 876 → look up the monorepo's project with `projects_read resource project action list` (Invoice or the monorepo project; if none fits, use `PROJ` and say so in your report); 876-projects-mobile → `PROJ`.
- Charter block: text between `<!-- BEGIN:876-ecosystem` and `<!-- END:876-ecosystem -->` in each repo's `AGENTS.md` must equal `plans/ecosystem-docs-engine/guidance/charter-block.md` in 876-projects (until Phase 7 moves the source into 876 Projects guidance).

## Steps
1. `cli/src/project-manifest.ts`: find `.876/project.json` walking up from cwd; parse and validate with zod; export `readProjectManifest(cwd)`.
2. MCP and CLI: when no Brief, Issue or project is passed, `projects_context` and `projects_session start` use the manifest's project instead of reporting "project unknown". The `REPO_CONTRACT_STALE` warning must not appear for a repo with a valid manifest. Find where `repoContract` and `GUIDANCE_NOT_RESOLVED` are produced (`grep -rn "REPO_CONTRACT_STALE\|GUIDANCE_NOT_RESOLVED" apps mcp sdk cli`) and make them resolve from the manifest. If `GUIDANCE_NOT_RESOLVED` comes from a server error, find and fix the cause; report the root cause.
3. `eight76 doctor`: new checks "project manifest" (present, valid, project exists) and "charter block" (present and identical to the canonical block when the canonical file is reachable).
4. `eight76 guidance check --strict`: also fails when the charter block differs.
5. Guidance enforcement: make `projects/planning-folder` and `projects/progressive-docs` `required` for organization scope (wherever enforcement for bundled/system guides is defined; `grep -rn "enforcement" sdk/src/guidance`). Do not change their body text.
6. Write the three `.876/project.json` files.
7. Tests for 1-5. Run `pnpm vitest run` on touched tests and `pnpm tsc --noEmit` for `cli`, `mcp` and `apps/api`.

## Report
Root cause of `GUIDANCE_NOT_RESOLVED`, files changed, checks as observed. Never commit.

## Continuation (2026-11-19, Gemini Neon xhigh)
`mcp/**` belongs to another orchestrator's run (mcp-tool-surface): do NOT edit it. Do the cli, guidance module, sdk guidance and `.876/project.json` parts; for the MCP context-resolution part write the exact change (file, function, code) in your report under "Notes for the orchestrator". Other workers are in `src/features/docs/**` and `apps/api/src/modules/docs/**`, `module-state/**`: do not touch them. Phase 2 (`cli/src/run-finalize*.ts`) is committed; do not change it.
