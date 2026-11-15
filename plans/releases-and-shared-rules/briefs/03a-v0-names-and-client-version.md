# Phase 03a: client version check, names, docs, placeholder, rule

**Worker:** Argon high. **Branch:** `feature/releases-and-shared-rules`, worktree `/root/projects/876-projects-release-plan`.
Read `00-shared-rules.md` first.

## 1. Client compatibility by version (D03)

Files: `sdk/src/client-compat.ts`, `sdk/src/client-compat.test.ts`, `apps/api/src/http/middleware/client-compatibility.ts`,
`apps/api/src/application.ts`, `mcp/src/build-info.ts`, `mcp/src/doctor.ts`, `cli/src/api-version.ts`, and their tests.

- Delete `PROJECTS_CLIENT_CONTRACT`, `MIN_SUPPORTED_CLIENT_CONTRACT`, `CLIENT_CONTRACT_HEADER`,
  `MIN_CLIENT_CONTRACT_HEADER` and every use.
- Add `CLIENT_VERSION_HEADER = 'x-projects-client-version'`, `MIN_CLIENT_VERSION_HEADER = 'x-projects-min-client-version'`
  and `MIN_CLIENT_VERSION = '0.0.0'` in `client-compat.ts`.
- `ClientIdentity.contract: number` becomes `version: string`. Clients (MCP, CLI, SDK runtime) send their own
  `package.json` version, read at build time the way `mcp/src/build-info.ts` reads its revision today.
- Comparison: SemVer precedence on `0.x.y[-pre.n]`. Write a small `compareVersions(a, b)` in `client-compat.ts` (no new
  dependency); prerelease sorts before its release. Test: `0.1.0-alpha.1 < 0.1.0 < 0.1.1 < 0.2.0`.
- The middleware answers `projects/client-outdated` when the sent version is lower than `MIN_CLIENT_VERSION`. No version
  header → `unidentified`, served (unchanged).
- `clientOutdatedMessage`: text from `guidance/mcp-tools.md` § "Outdated client".
- Update the module comment at the top of `client-compat.ts` to describe the version check in four lines; no history.

## 2. Names

- `RunFinalizationSnapshotV1` → `RunFinalizationSnapshot` (`sdk/src/run-finalization-snapshot.ts`,
  `apps/api/src/modules/delivery/delivery.finalization-repository.ts`, imports). If `RunFinalizationSnapshot` already
  exists as another type, stop and report.
- `AttachmentCursorV1` → `AttachmentCursor` (`apps/api/src/modules/record-attachments/record-attachments.cursor.ts`).
  If the cursor's encoded payload contains a version marker (`v: 1` or similar), remove the field from new cursors and
  reject cursors that carry it as invalid (cursors are short-lived; no compatibility).

## 3. Docs

- `git mv docs/architecture/agents-docs-v2-contract.md docs/architecture/agents-docs-contract.md` and
  `git mv docs/architecture/projects-live-view-v2.md docs/architecture/projects-live-view.md`. If the target name
  exists, stop and report. Update every link (`grep -rn` over `*.md`, `*.ts`, `README.md`, `docs/history/FREEZE.md`).
  Do not edit files under `plans/*/reports/` (history).
- In the two renamed files, replace "v2" wording in titles and headings with the plain name. Leave quoted history alone.

## 4. Release placeholder

`src/features/projects/releases/releases-view.tsx:120`: placeholder `0.1.0`.

## 5. Rule

- `git mv .agents/rules/unversioned-defaults.md .agents/rules/versions.md`; replace its content with
  `plans/releases-and-shared-rules/guidance/rule-versions.md` exactly.
- Update the row in `.agents/rules/identity/index.md` to link `versions.md`, and add the same row to
  `.agents/rules/code/index.md` with trigger "adding or changing a version, manifest format, API prefix, or anything named *Version".
- Run `pnpm check:instructions`.

## Checks

- `pnpm vitest run sdk/src/client-compat.test.ts apps/api/src/http/middleware mcp/src cli/src/api-version.test.ts`
- MCP typecheck (00-shared-rules).
- `pnpm check:instructions`.
- The grep in `03-community-v0.md` restricted to this brief's names.
