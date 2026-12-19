# Report: Documentation reference commands in the CLI and MCP

Issue: PROJ-968 · Phase 13 · Branch `feat/docs-reference-commands` (from `feat/docs-duties`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

An agent in one project can now read another project's API endpoint, SDK method, type or error code through the CLI, SDK or MCP without its repository and without loading the whole reference. Lists return titles and keys only; a single read returns one contract with its page text (cut at 6000 characters) and its links. Cross-project reads need `documentation.read` and are allowed only where the worker's launching person can read the target project; writes, checks, gaps and policy reads stay on the worker's own Run project, and page visibility tiers still apply to what is returned.

## Changes

- API (`apps/api/src/modules/docs/`):
  - `docs.reference-reads.ts` (new): `GET …/docs/entities/by-key?key=` returns one contract with its coverage state, its bound page when the reader can see it, and for an error its reference entry; `GET …/docs/errors` lists the error reference; `GET …/docs/errors/by-code?code=` returns one code with the endpoints and SDK methods that raise it.
  - `docs-team-authorization.ts`: `launcherReads` option and `launcherReader`: on reference routes a Run-bound agent reading another project is judged with its launcher's read access, never for a write, and never without a live launcher.
  - `docs.routes.ts`: reference routes (`publications`, `pages`, `pages/by-key`, `pages/:pageRef`, `search`, `coverage/contracts`, `entities/by-key`, `errors`, `errors/by-code`) use that option.
  - `delivery/delivery.worker-authorization.ts`: those routes accept a worker with `documentation.read` on another project when its launcher can read it; `docs/check`, `gaps`, `catalog` and `policy` keep the Run project only. `coverage/contracts` and the three new routes join the worker allowlist.
- SDK: `docs.entities.retrieve`, `docs.errors.list`, `docs.errors.retrieve` (`sdk/src/resources/docs.ts`), their schemas (`sdk/src/types/docs-references.ts`), and shared plain-text formatters for the CLI and MCP (`sdk/src/docs-reference-format.ts`). `docs.publications.list/retrieve`, `docs.search` and coverage already existed and are reused.
- MCP (`mcp/src/docs-reference-tools.ts`, new): `docs_reference.list` (kind `api` or `sdk`, titles and keys), `docs_reference.get` (one entity, bounded text, page reduced to key, title and summary in the structured result), `docs_error.list`, `docs_error.get`, `docs_page.search`, `docs_coverage.get` (counts only). All read-only behind `documentation.read` in `tool-policy.ts` and listed in the operation catalog.
- CLI (`cli/src/docs-commands.ts`, new; `cli.ts`): `eight76 docs list | search <query> | reference --kind api|sdk [--entity <key>] | errors [--code <code>] | coverage | check --changed [--base <ref>]`, each with `--project` (default from `.876/project.json`) and `--json`. `check --changed` sends the branch's changed, uncommitted and untracked paths (deleted ones marked) to the docs check and prints the required changes.

## Changed files

- `apps/api/src/modules/docs/docs.reference-reads.ts` (new), `docs.controller.ts`, `docs.routes.ts`, `docs-team-authorization.ts`; `apps/api/src/modules/delivery/delivery.worker-authorization.ts`
- `sdk/src/types/docs-references.ts` (new), `sdk/src/docs-reference-format.ts` (new), `sdk/src/resources/docs.ts`, `sdk/src/contracts.ts`
- `mcp/src/docs-reference-tools.ts` (new), `mcp/src/tool-definitions.ts`, `mcp/src/tool-policy.ts`, `mcp/src/operations/catalog.ts`
- `cli/src/docs-commands.ts` (new), `cli/src/cli.ts`
- Tests: `apps/api/src/modules/docs/__tests__/docs.reference-reads.test.ts` (new), `docs-team-authorization.test.ts`, `apps/api/src/modules/delivery/__tests__/delivery.worker-reference-reads.test.ts` (new); `sdk/src/docs-reference-format.test.ts` (new), `sdk/src/resources/docs.test.ts`; `mcp/src/docs-reference-tools.test.ts` (new), `mcp/src/operations/registry.test.ts`; `cli/src/docs-commands.test.ts` (new)

## Verification

- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.reference-reads.test.ts src/modules/docs/__tests__/docs-team-authorization.test.ts src/modules/delivery/__tests__/delivery.worker-reference-reads.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts src/modules/delivery/__tests__/delivery.worker-granted-scope.test.ts`: all passed (5 + 6 + 60). The cross-project tests cover a read allowed where the launcher can read the target, one refused where it cannot, one refused without a launcher, one refused without `documentation.read`, and checks and gaps kept on the Run project.
- `cd sdk && pnpm exec vitest run src/resources/docs.test.ts src/docs-reference-format.test.ts`: 26 and 5 passed.
- `cd mcp && pnpm exec vitest run src/docs-reference-tools.test.ts src/docs-publication-tools.test.ts`: passed (7 new; bounds: the page text is cut at 6000 characters and section bodies are left out of the structured result; a list returns titles and keys only; a refused read comes back as a tool error).
- `cd mcp && pnpm exec vitest run src/operations/registry.test.ts`: 14 of 15 fail, the same 14 that fail on the base branch (zod JSON schema conversion when the server is built); the catalog inventory test that lists the new names is one of them, so it did not run.
- `cd cli && pnpm exec vitest run src/docs-commands.test.ts src/cli.test.ts`: 8 and 17 passed. The CLI tests compare exact output text for each command (the output snapshots the Brief asks for).
- Type check of touched files in `sdk`, `mcp`, `cli` and `apps/api`: no new errors (the three `delivery.worker-authorization.ts` nullability errors are on the base branch). ESLint on new files: clean.

Not run:

- The route-level authorization against a real database (the launcher's access is evaluated by `evaluateLauncherProjectCeiling`, mocked in the tests).
- The acceptance check "from the Stormcloud project, an agent reads a Billing SDK method and a Storage endpoint": it needs 876 Projects with those references written, which this delivery may not reach.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases.
- SDK naming follows the existing resource: coverage stays `docs.contractCoverage` (the old `docs.coverage` is a function for page coverage and cannot also hold `retrieve` without breaking callers), and search stays `docs.search`. `docs.publications.list/retrieve` already existed.
- The Brief names MCP workflows `docs.search` and `docs.view`; neither exists in the code. The new tools follow the catalog's naming for reads (`docs_page.search`, `docs_reference.get` and so on).
- "Private publications stay private": publications carry `internal` or `customer` visibility, not private. What is returned goes through the existing page read, so its reader tiers apply, and private projects follow the launcher's project access.
- `eight76 docs search` and `errors` read one project at a time; there is no organization-wide docs search to call.

## Known limitations

- A plain worker reads another project only when the token names a launching person; a worker launched without one reads only its own project.
- `docs_reference.get` loads the project's contract items to find one entity; it does not page.
- `check --changed` sends at most 200 paths (the API's limit) and says when it cut the list.
