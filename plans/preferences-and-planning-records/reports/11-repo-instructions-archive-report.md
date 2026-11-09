---
brief: 11-repo-instructions-archive
status: complete
result: Archived repository instruction files and skills into 876 as project-scope draft guidance mirrored from HEAD.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T19:59:25Z
ended: 2026-11-09T20:20:00Z
attempt: 1
---

# Phase 11 report: Archive repository instructions and skills in 876

## Outcome

Complete. `eight76 guidance import-repo --project <id|key>` collects repository instruction charters (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) at root and across subfolders, along with all `.md` files under `.agents/rules/**` and `.agents/skills/**` at `HEAD`. Files bearing secrets are detected with `redactSecrets` and skipped locally without sending, and files exceeding 128 KiB are skipped locally as too large. The API endpoint mirrors these files into 876 as project-scoped draft guidance revisions that are never published or delivered to agents. Subsequent runs update changed files while leaving unchanged files un-redrafted, and attempts to publish mirrored guidance are refused with `projects/guidance-mirrored-not-publishable`.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/http/errors.ts` | Added `projects/guidance-mirrored-not-publishable` error code (409) |
| `apps/api/src/modules/guidance/guidance.service.ts` | Added release refusal for artifacts with `sourceMode: 'mirrored'` |
| `apps/api/src/modules/guidance/guidance.repository.ts` | Added `updateSource` helper function to update artifact source metadata |
| `apps/api/src/modules/guidance/guidance.instruction-archive.ts` | New instruction archive service with slug derivation, kind assignment, remote URL normalization, repository resolution, card summary extraction, and `archiveInstructions` service |
| `apps/api/src/modules/guidance/guidance.routes.ts` | Registered `POST /guidance/instruction-archive/:projectId` under `requireInternalKey` |
| `apps/api/src/modules/guidance/guidance.controller.ts` | Added `archiveInstructions` controller action |
| `apps/api/src/modules/guidance/guidance.instruction-archive.test.ts` | New unit test suite verifying slug derivation, kinds, URL normalization, initial archive, idempotent second run, empty file skip, tenant scope verification, mirrored release refusal, and resolver regression |
| `sdk/src/types/guidance.ts` | Allowed `.` and `_` in slug regex (`^[a-z0-9._-]+(?:\/[a-z0-9._-]+)*$`); exported `instructionArchiveInputSchema`, `instructionArchiveResultSchema`, and related types |
| `sdk/src/resources/guidance.ts` | Added `archiveInstructions` method to guidance SDK client |
| `cli/src/guidance-archive.ts` | New CLI command handler and file collector for `eight76 guidance import-repo` with secret detection, size filtering, and summary formatting |
| `cli/src/guidance-archive.test.ts` | New unit tests for target matching, file collection at HEAD, secret skipping, size skipping, exact summary formatting, and CLI dispatch |
| `cli/src/cli.ts` | Added `guidance` group dispatch and updated usage help output |
| `cli/README.md` | Documented `eight76 guidance import-repo` command in synopsis and new Instruction archive section |

## Contracts added or changed

- **Error code**: `projects/guidance-mirrored-not-publishable` (409) with message `"Mirrored repository instructions are archived, not delivered; the repository files are the source."`
- **Route**: `POST /v1/organizations/:organizationId/guidance/instruction-archive/:projectId`
- **SDK types**: `instructionArchiveFileSchema`, `instructionArchiveInputSchema`, `instructionArchiveSkippedSchema`, `instructionArchiveResultSchema`, `InstructionArchiveFile`, `InstructionArchiveInput`, `InstructionArchiveSkipped`, `InstructionArchiveResult`
- **SDK method**: `guidance.archiveInstructions(org, projectId, body, options)`
- **CLI command**: `eight76 guidance import-repo --project <id|key> [--repo <path>]`

## Decisions taken and deviations

- **Route placement**: Brief 3 suggested checking `internal-auth.ts` route scoping to choose between `/guidance/instruction-archive/:projectId` and `/delivery/projects/:projectId/instruction-archive`. We retained `POST /guidance/instruction-archive/:projectId` because `internal-auth.ts` allows routes beginning with `/guidance/` under `projects.platform.manage` or `guidance.read`, both of which CLI credentials possess.
- **Slug validation**: `guidanceArtifactInputObjectSchema` regex previously disallowed periods and underscores (`^[a-z0-9-]+(?:\/[a-z0-9-]+)*$`). We broadened it to `^[a-z0-9._-]+(?:\/[a-z0-9._-]+)*$` to allow mirrored path slugs such as `mirror/.agents/rules/api/index`.
- **Project lookup**: Supported both project ID and project key in `archiveInstructions` lookup (`prisma.project.findFirst({ where: { tenantId, OR: [{ id }, { key }] } })`) so `eight76 guidance import-repo --project <id|key>` works with keys seamlessly.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/guidance` | 5 passed, 1 skipped (50 passed tests) | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/guidance-archive.test.ts` | 1 passed (9 passed tests) | Observed |
| `pnpm --filter @876/projects exec vitest run src/types/guidance.test.ts` | 1 passed (24 passed tests) | Observed |
| `cd cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean exit code 0 on initial run; code 137 under host memory pressure | Observed (initial pass) / could not run here (subsequent) |
| `pnpm exec eslint <changed files>` | 0 errors | Observed |
| `pnpm exec prettier --write <changed files>` | formatted cleanly | Observed |

## Out-of-scope edits

- `apps/api/src/modules/guidance/guidance.repository.ts`: Added `updateSource` helper function as explicitly instructed by Brief 11 Step 2.iv (`add a small repository update function`).

## Not done

none

## Notes for the orchestrator

- Mirrored guidance artifacts are created with `status: 'draft'`, `sourceMode: 'mirrored'`, and draft revisions only. The resolver and `guidance_get` return only published revisions, ensuring that mirrored instructions are never delivered to agent sessions.
- `service.release` blocks releasing any artifact whose `sourceMode === 'mirrored'` with error `projects/guidance-mirrored-not-publishable`.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Implementation follows the brief (draft-only mirrored artifacts, release refusal, secret skip). The worker's later `tsc` in `cli` was killed under host memory pressure and is treated as not run.
Checks: `vitest run src/modules/guidance` (api) — 50 passed, 11 skipped — observed; `vitest run guidance-archive cli` (cli) — 20 passed — observed; `vitest run src/resources src/types/guidance` (sdk) — 393 passed — observed; cli `tsc` — not run (host limit)
