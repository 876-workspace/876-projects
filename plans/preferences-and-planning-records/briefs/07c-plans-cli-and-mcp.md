# Phase 7c: `eight76 plans import/export`, manifest, and MCP `plan_import`

Size: M. Worker: Gemini (agy2). Index: `briefs/07-folder-import-export.md`. Depends on 07b (accepted).

## Goal

People and agents can import a planning folder with one command or tool call, and the folder keeps a `manifest.json` of 876 ids. A Plan can be exported back to a folder. Proven by the CLI and MCP tests below.

## Context

- SDK `delivery.planImports.create(org, projectId, body)` (07b) → `PlanImportResult`.
- Export sources:
  - `plan_export` (`client.plans.export(org, projectId, planId, { format: 'markdown' })`) for `plan.md`;
  - Briefs: `client.delivery.briefs` list by run (find the list method; the Run comes from the Plan's latest Run, `client.delivery.runs.list` filtered by `planId` or the run whose `sourceRef` starts with `plan-import:`);
  - Decisions: `client.delivery.planDecisions.list(org, planId)`.
- CLI dispatch: `cli/src/cli.ts` groups (~800–890); the credential helper `resolveDelegationApi(homeDir)` (`cli/src/daemon/delegations.ts`); 09b added `commits` in the same style.
- Project resolution: the API accepts project id or key in `projectRef` paths (the plans routes do). Check whether the delivery `projects/:projectId` routes accept keys; if not, resolve the key through `client.projects.retrieve`.
- MCP registration style: `decisions_*` in `mcp/src/tool-definitions.ts`; the policy helper `orchestratorWrite` or equivalent in `mcp/src/tool-policy.ts`.
- Texts: `guidance/tools.md` §`plan_import`; `guidance/runtime-text.md` §7 (the `eight76 plans import` summary lines).

## Scope

You may change only: `cli/src/plans.ts` (new) and its test, `cli/src/cli.ts` (dispatch and two help lines), `cli/README.md` (one section), `mcp/src/plan-import-tools.ts` (new) and its test, `mcp/src/tool-definitions.ts` (one registration call), and `mcp/src/tool-policy.ts` (one entry).

## Steps

1. **`readFolder(dir)`** (in `cli/src/plans.ts`): walk `dir` recursively, skipping `tools/`, `node_modules`, dot-folders and files over 500 KB. Read `.md` and `.json` files as `{ path: <relative, forward slashes>, content }`. Cap at 500 files; if exceeded, fail with `Too many files in {dir} (more than 500).` (agent-facing CLI text; add it to `runtime-text.md` §7).
2. **`eight76 plans import <folder> --project <id|key> [--issue <key>] [--dry-run]`**:
   1. Read the folder. `folder` = the base name of `<folder>`. `lastImportedAt` = `manifest.json`'s `importedAt` if present.
   2. Call `planImports.create`.
   3. Print the §7 summary line, then one line per `conflict` and `staged` item (§7 formats). Count actions from `items`.
   4. Unless `--dry-run`, write `manifest.json` (pretty, 2 spaces):

```json
{ "schemaVersion": 1, "importedAt": <seconds>, "project": "<project>", "planId": "...", "runId": "...", "issueId": "...",
  "files": { "<path>": { "kind": "...", "id": "...", "action": "..." } } }
```

   5. Exit code: 0 when there are no conflicts, 3 when there are conflicts, 1 on error.
3. **`eight76 plans export <planId> <folder> --project <id|key>`**:
   - Write `plan.md` (the export body).
   - Write `briefs/<key>.md` for each Brief of the Plan's Run, adding front matter `size`, `parent` (parent key) and `parentSections` when set.
   - Write `decisions/D<nn>-<kebab title>.md` with front matter `{ id: Dnn, status, date: <decidedAt or createdAt as YYYY-MM-DD> }` and sections `# Dnn: <title>`, `## Status`, `## Context`, `## Decision`, `## Rationale`, `## Alternatives considered` (as a list), `## Consequences`, `## Verification`. Omit empty sections except Status, Context, Decision and Rationale.
   - Write `manifest.json`.
   - Never overwrite an existing file unless `--force` is passed. Without it, print `exists: {path}` for each skipped file and exit 3. Add `exists: {path}` to `runtime-text.md` §7.
   - Kebab title: lowercase, non-alphanumerics → `-`, trimmed, at most 60 characters.
4. **CLI dispatch** and help lines, following the existing format:
   - `plans import <folder> --project <id|key> [--issue <key>] [--dry-run]   Import a planning folder into 876`
   - `plans export <planId> <folder> --project <id|key> [--force]   Write a Plan to a planning folder`
5. **README**: a `plans` section with both commands and one sentence each.
6. **MCP `plan_import`**: parameters and description exactly from `tools.md` (`project`, `files`, `issue`, `dryRun`). `folder` is not a parameter, so use the name `import`. Agents pass file contents directly. The handler calls `planImports.create` with `folder: 'import'` (plan `sourceRef` values are then per project; acceptable for agent imports, note it). It returns the §7 summary text plus the items in structured content. Policy: orchestrator write, full profile included.

## Tests to write

1. `readFolder` skips `tools/` and dot-folders, uses relative forward-slash paths, and enforces the caps with the exact message.
2. Import: with a mocked SDK, the summary and conflict/staged lines are exact; the manifest is written with ids; `--dry-run` writes no manifest; exit codes are 0, 3 and 1.
3. Export: writes the expected files with front matter and sections for a mocked Plan, two Briefs (one child) and one Decision; refuses to overwrite without `--force` (`exists:` line, exit 3).
4. MCP: the description equals `tools.md`, and the handler formats the summary.

## Done when

- `pnpm --filter @876/agent-runtime exec vitest run src/plans.test.ts` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run src/plan-import-tools.test.ts` passes, and the MCP typecheck is clean. Observed.
- CLI typecheck clean, or could not run here.
- Orchestrator check after acceptance: import a copy of `plans/agent-delegation` into a scratch project (index "Done when").

## Report

`plans/preferences-and-planning-records/reports/07c-plans-cli-and-mcp-report.md`.
