# Phase 8a review

- Reviewed: uncommitted `mcp/**` and `sdk/src/{types,resources}/docs*` against `briefs/08-mcp-items.md`, `reports/08a-mcp-items-neon-report.md`, and the Notes for the orchestrator in `03a-docs-archive-api-neon-report.md` and `01-policy-wiring-neon-report.md`.
- Date: 2026-11-19. Read-only; no git changes.

## Verdict: accept (two minor fixes recommended, none blocking)

## Verification run

- `mcp`: `pnpm vitest run` → 99 files, 966 tests, all pass.
- `sdk`: `pnpm vitest run src/resources/docs.test.ts` → 18 tests pass.
- `mcp`: `pnpm tsc --noEmit` clean. `eslint` on all touched mcp/sdk files clean.
- No processes left running by this review. The one `vitest`-matching process in `ps` is the harness shell wrapper, not a test run.

## What checks out

- **Registration matches `docs.write`.** All three workflows are in the catalog (`mcp/src/operations/catalog.ts:400,414,428`), `tool-policy.ts:146-160` (`write`, `documentation.manage`, `Project`, exactly the 03a snippet), the handlers in `docs-unit-tools.ts`, the text in `docs-tool-text.ts:37-53` and `vocabulary-instructions.ts:13`. Each handler calls `requireWriteCapability('documentation.manage', { projectId })` before the SDK call, the same as `docs.write`. Permissions are not weakened.
- **`docs.delete` is destructive and refuses without confirm, at three layers.**
  - The catalog marks it `effect: 'destructive'`.
  - `gateway/workflow.ts:58` adds it to `CONFIRM_WORKFLOWS`.
  - The tool schema requires `z.literal(true)`, and the handler re-checks `confirm`.
  - `workflow.test.ts:161-259` proves refusal with no confirm, `confirm:false` and inner `confirm:false`, with zero HTTP requests. It also proves archive, restore and confirmed delete hit the `/docs/pages/{archive,restore,delete}` endpoints with the right bodies. `security.test.ts` and the `workflow.test.ts` confirm loop now include `docs.delete`.
- **Surface budget holds.** Still six gateway tools (`registry.test.ts:51`, `server.test.ts`). The only change to `tool-surface-budget.test.ts` adapts the legacy-map lookup to an optional `legacy`. No threshold or count was loosened. The 229→232 operation count is the three new operations.
- **No legacy aliases or version fields.** The new catalog records carry no `legacy` name. SDK methods and types add no version fields.
- **Manifest resolution is fail-safe.**
  - In `context.ts`, the order is assignment, then env, then manifest. Env is trimmed and an empty value is ignored.
  - An invalid manifest surfaces `Unavailable: Invalid project manifest (...)` and does not throw or guess a project.
  - A missing manifest leaves the previous "project unknown" behaviour.
  - In `agent-session-tools.ts`, the manifest is read only when `project`, `issue`, `parent` and env are all absent. An invalid manifest returns `projects/invalid-manifest`.
  - `context.test.ts` and `agent-session-tools.test.ts` cover ok, invalid and env priority.
- **Existing tests not weakened.** `defects.test.ts` only isolates `cwd` to an empty temp dir. This is the fix the 01 notes call for, because the repo's own `.876/project.json` would otherwise be found. The body of the test is unchanged. `security.test.ts` only gains `docs.delete` in the list. `registry.test.ts` swaps `legacyTools.length` for the catalog size, which is correct now that three operations have no legacy name (see F02).
- **Scope.** All edits are in `mcp/**` and `sdk/src/{types,resources}/docs*`. `scripts/agent-tools/fleet-reap.sh`, `plans/mcp-tool-surface/**` and the 09 deploy brief and report are not part of 8a. `plans/mcp-tool-surface/plan.md` shows a large deletion (319 lines). It was already modified in the initial status. The orchestrator must keep it out of the Phase 8a commit.

## Findings

### F01 (minor): `resolveAssignmentGuidance` lets the manifest beat `PROJECTS_PROJECT_ID`

`mcp/src/guidance-tools.ts:~68` computes `const projectId = input.projectId ?? manifestProject`. The brief says env vars keep priority. `gateway/context.ts` passes `issueProject`, which already respects env, so that path is correct. The direct `context.guidance` tool at `guidance-tools.ts:183` passes the raw input. With `PROJECTS_PROJECT_ID=OTHER` and a manifest for `PROJ`, guidance resolves for `PROJ`.

Fix: in `guidance-tools.ts`, change the line to
`const projectId = input.projectId ?? (process.env.PROJECTS_PROJECT_ID?.trim() || undefined) ?? manifestProject`.
Add a case to `guidance-tools.test.ts` where env is set, the manifest differs, and the env value wins.

### F02 (minor): making `legacy` optional loosens the legacy-map invariant

`catalog.ts:18` makes `legacy` optional for the whole catalog, so any future operation can skip the legacy name without a test noticing. `registry.test.ts:~68` now only checks the legacy names that exist.

Fix: keep the optional type. In `registry.test.ts`, assert that the operations without a `legacy` are exactly `['docs.archive', 'docs.delete', 'docs.restore']`. A new gap then fails loudly.

### F03 (nit): `protocol.test.ts` blanket-404s every fetch

`gateway/protocol.test.ts:72-80` makes every unmocked HTTP call return 404 so the manifest-driven project lookups cannot hit the network. It works and does not hide an assertion. It does mask any new unmocked call as a not-found result.

Fix (optional): scope the mock to `/projects/` overview URLs, or put a one-line comment on why it exists.
