# Phase 11: Archive repository instructions and skills in 876

Size: M. Worker: Gemini (agy2). Single brief (not split). Wave 2. Depends on Phase 01 (accepted).

## Goal

`eight76 guidance import-repo --project <id|key>` stores a project's CLAUDE.md, AGENTS.md, GEMINI.md, `.agents/rules/**` and `.agents/skills/**` in 876 as project-scope guidance mirrored from a git revision. The files are stored but never delivered to agents. Re-running updates only changed files, and files that look like they contain secrets are refused. Proven by the API and CLI tests below.

## Decisions that apply

- **D12**: "one small phase adds `eight76 guidance import-repo`. It reads instruction files, `.agents/rules/*` and `.agents/skills/*` at `HEAD`, secret-scans them, and upserts project-scope guidance with `sourceMode: 'mirrored'` and source metadata. … The resolver **does not deliver** `mirrored` artifacts to agents."
- **Implementation choice (recorded here):** mirrored artifacts are stored as **draft revisions that are never published**. The resolver and `guidance_get` already return only published revisions, so no resolver change is needed and nothing can be delivered by accident. Publishing a mirrored artifact is refused (step 4).

## Context

- Guidance artifacts (`apps/api/prisma/schema/guidance.prisma`):
  - `sourceMode` (`projects | repository | mirrored`), `sourceRepositoryId`, `sourcePath`, `sourceRevision`, `sourceChecksum`, `sourceSyncedAt`, `scopeType`, `scopeId`, `status`, `managedBy`;
  - unique `(scopeKey, slug)`; revisions in `GuidanceRevision`.
- Guidance repository (`apps/api/src/modules/guidance/guidance.repository.ts`): `create(input, actor)` (~217), `draft(guidanceId, input, actor, source)` (~248), `retrieveExact(organizationId, slug, scopeType, scopeId)`, `release(...)` (~308). Input schemas `guidanceArtifactInputSchema` and `guidanceRevisionInputSchema` (`sdk/src/types/guidance.ts`). Bodies are capped at 128 KiB, and a card summary of 120 words or fewer is required.
- Guidance service `release(organizationId, slug, …)` (`guidance.service.ts` ~358): add the mirrored refusal there.
- Projects belong to a tenant: `repository.projectBelongsToTenant(tenantId, projectId)`.
- Kinds: `core` for root charters (CLAUDE.md, AGENTS.md, GEMINI.md), `rule` for `.agents/rules/**`, `skill` for `.agents/skills/**`.
- Secret redaction: `redactSecrets(text)` in `cli/src/daemon/redact.ts`. A file is "secret-bearing" when `redactSecrets(content) !== content`.
- Repository remote: `normalizeRemoteUrl` and repository resolution from 09a (`apps/api/src/modules/delivery/delivery.attribution.ts`).
- CLI dispatch: `cli/src/cli.ts` groups; credential helper `resolveDelegationApi(homeDir)`.
- Agent-facing CLI line: `guidance/runtime-text.md` §7 (`eight76 guidance import-repo` summary).

## Scope

You may change only:

- `apps/api/src/modules/guidance/guidance.instruction-archive.ts` (new) and its test
- `apps/api/src/modules/guidance/guidance.routes.ts` and `guidance.controller.ts` (one route)
- `guidance.service.ts` (the `release` refusal)
- `apps/api/src/http/errors.ts` (one code)
- `sdk/src/types/guidance.ts` (`instructionArchiveResultSchema`)
- `sdk/src/resources/guidance.ts` (one method)
- `cli/src/guidance-archive.ts` (new) and its test
- `cli/src/cli.ts` (dispatch and help)
- `cli/README.md` (one section)

## Steps

1. **Slugs**: `mirror/<path with / kept, lowercased, characters outside [a-z0-9/._-] replaced by -, `.md` removed>`. Examples: `AGENTS.md` → `mirror/agents`, `.agents/rules/api/index.md` → `mirror/.agents/rules/api/index`. Scope: `project` / `projectId`.
2. **API service** `archiveInstructions(organizationId, projectId, body, actor)`:
   - Body: `z.strictObject({ repositoryId: z.string().min(1).optional(), remoteUrl: z.string().min(1).max(2000).optional(), revision: z.string().min(7).max(64), files: z.array(z.strictObject({ path: z.string().min(1).max(1024), content: z.string().max(131072) })).max(300) })`.
   - Resolve the tenant; the project must belong to it. Resolve the repository with the 09a resolver (`repositoryId`, else `remoteUrl`, else the project's only repository; `null` allowed).
   - For each file:
     1. `checksum` = sha256 of the content.
     2. Find the artifact with `retrieveExact(organizationId, slug, 'project', projectId)`.
     3. If none, `create` it with `{ slug, name: path, description: \`Mirrored from ${path}\`, kind, scopeType: 'project', scopeId: projectId, ownerType: 'organization', organizationId, sourceMode: 'mirrored', sourceRepositoryId, sourcePath: path, sourceRevision: revision, sourceChecksum: checksum, sourceSyncedAt: now }`.
     4. If it exists with the same `sourceChecksum`, the file is `unchanged`; only `sourceRevision` and `sourceSyncedAt` are updated (add a small repository update function).
     5. Otherwise add a draft revision with `{ bodyMarkdown: content, card: { summary: <first 100 words of the first paragraph>, rules: [] }, applicability: guidanceApplicabilitySchema.parse({}), enforcement: 'optional', changeSummary: \`Mirror ${path} at ${revision.slice(0, 7)}\` }` and update the source fields.
     6. Empty files are skipped with reason `empty`.
   - Return `{ archived: n, updated: n, unchanged: n, skipped: [{ path, reason }] }`.
   - The actor is the service actor. Follow how `create` is called from the guidance service for organization artifacts (`GuidanceActor` with `actorId`).
3. **Route**: `POST /guidance/instruction-archive/:projectId` behind `requireInternalKey`. `requireInternalKey` allows `projects.platform.manage` for routes outside `/guidance/` and `/guidance-admin`. Check the route-to-scope mapping in `internal-auth.ts` (~170) and pick a path that the CLI's credential can call; if needed, place it under `/delivery/projects/:projectId/instruction-archive` instead, and say which in the report.
4. **Release refusal**: in `release`, if the artifact's `sourceMode === 'mirrored'`, return a new error `projects/guidance-mirrored-not-publishable` (409) with the message `Mirrored repository instructions are archived, not delivered; the repository files are the source.`. (Already in `guidance/errors.md`, row 11.)
5. **SDK**: `guidance.archiveInstructions(org, projectId, body)` and `instructionArchiveResultSchema`.
6. **CLI** `eight76 guidance import-repo --project <id|key> [--repo <path>]`. `<path>` defaults to the current directory's git root (`git rev-parse --show-toplevel`).
   - Collect, at `HEAD` (`git ls-files` filtered, read with `git show HEAD:<path>` so uncommitted edits are not archived): `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` at the root and in any subfolder, plus every `.md` under `.agents/rules/` and `.agents/skills/`.
   - Secret-check each file with `redactSecrets`; secret-bearing files are skipped locally with reason `possible secret`, and never sent.
   - Files over 128 KiB are skipped with reason `too large`.
   - Call `archiveInstructions` with `revision` = `git rev-parse HEAD` and `remoteUrl` from `git remote get-url origin`.
   - Print the §7 line (`Archived {count} instruction files from {repository}@{shortSha} ({skipped} skipped: {reasons}). They are stored, not delivered to agents.`). `{count}` = archived + updated, `{repository}` = the remote URL or the folder name, `{reasons}` = `path (reason)` items joined with `, `, or `none`.
   - Exit 0 on success, 1 on error.
7. **Help** line `guidance import-repo --project <id|key> [--repo <path>]   Archive this repository's agent instructions in 876` and a README section.

## Tests to write

1. API: the first run creates three artifacts (core, rule, skill) as drafts, with no published revision, `sourceMode: 'mirrored'` and the right slugs. A second run with one changed file gives 1 updated and 2 unchanged. An empty file is skipped. A project outside the tenant is refused.
2. Releasing a mirrored artifact gives `projects/guidance-mirrored-not-publishable`.
3. Resolver regression: after archiving, `resolve` for the project returns none of the mirrored slugs.
4. CLI:
   - the collector picks the expected paths from a fake `git ls-files`;
   - a secret-bearing file is skipped and not sent (use a fake token such as `ghp_` followed by 36 characters from a fixture constant);
   - the summary line is exact.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/guidance` passes. Observed.
- `pnpm --filter @876/agent-runtime exec vitest run src/guidance-archive.test.ts` passes. Observed.
- CLI typecheck clean, or could not run here.

## Not in this brief

Delivering mirrored files to cloud agents, two-way sync, drift alerts (D12 follow-up).

## Report

`plans/preferences-and-planning-records/reports/11-repo-instructions-archive-report.md`.
