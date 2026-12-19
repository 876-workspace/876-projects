# Documentation reference commands in the CLI and MCP

Issue: PROJ-968 · Plan: Developer documentation publications and source discovery, Phase 13 · Worker: Codex Sol medium
Decisions: D01

## Objective

An agent in any project reads another project's API endpoint, SDK method or error code through the CLI, SDK or MCP, without repository access and without loading a whole reference.

## Where you work

Worktree `/root/wt/docs-publications`, branch `feat/docs-reference-commands` from the integration branch `feat/documentation-publications`. Do not commit; the orchestrator commits after review and opens the PR into the integration branch. Edit `cli/src/` (docs commands), the Projects SDK docs resource, `mcp/src/docs-unit-tools.ts` or a new `mcp/src/docs-reference-tools.ts`, `mcp/src/tool-policy.ts`, `apps/api/src/modules/docs/` read routes as needed, and tests.

## Current code

- MCP workflows `docs.check`, `docs.write`, `docs.search` and `docs.view` exist; `docs.search` reads `DocsSearchDocument`.
- Cross-project reads follow the organization's project access rules in `apps/api/src/modules/software/project-access.ts`.

## Target shape

1. CLI: `eight76 docs list --project <key>`, `eight76 docs search <query> [--project]`, `eight76 docs reference --project <key> --kind api|sdk [--entity <key>]`, `eight76 docs errors --project <key> [--code]`, `eight76 docs coverage --project <key>`, `eight76 docs check --changed` (git diff paths). Follow existing `eight76` command conventions and output modes.
2. SDK: `docs.publications.list/retrieve`, `docs.entities.retrieve`, `docs.coverage.retrieve`, `docs.errors.list/retrieve`, `docs.search`, under the existing SDK resource layout.
3. MCP: bounded reads that return one endpoint, method, type or error page with its links; a list call returns titles and keys only.
4. Authorization: `documentation.read` on the target project; private publications stay private.

## Tests

CLI output snapshots, SDK method tests, MCP bounds, a cross-project read allowed and one refused. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery.

## Out of scope

Writing references.

## Report

Write `plans/documentation-publications/reports/13-reference-commands-cli-and-mcp.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
