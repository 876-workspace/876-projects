# Phase 1 review: ecosystem policy wiring

Verdict: **fix needed** (no blockers; F01 and F02 must be fixed before commit, F03-F06 are small).

Checked: Brief and Continuation, `git diff` for `cli/src`, `apps/api/src/modules/guidance`, `sdk/src/guidance`, the untracked files there, the three `.876/project.json` files. `git status mcp` is clean, so nothing in `mcp/**` was edited. Vitest run by me: sdk `src/guidance` 7 files / 99 tests pass; cli manifest, charter, doctor and guidance-sync 4 files / 15 tests pass; api guidance service and repository 2 files / 32 tests pass. I did not run tsc (host OOM per memory).

Passed checks: the manifests are valid, identical in shape, contain no secrets, and use org `org_fa2cfb0bce834ae6a6537830159e5f14` and profile `standard-development` (PROJ, INV, PROJ). `seed.ts` changes only `scopeType` and `enforcement`, with no body, summary or title change. Doctor and guidance check only read files and write nothing. The MCP edit A/B/C in the report is minimal and uses existing exports, subject to F05.

## Findings

### F01 (medium) `.876/project.json` cannot be committed in 876-projects or 876
`/root/projects/876-projects/.gitignore:74` and `/root/projects/876/.gitignore:74` contain `.876/`, and `git check-ignore -v .876/project.json` confirms it is ignored. The manifests would never reach a clone, so doctor on any fresh checkout reports "project manifest missing". The report flags this but does not fix it, and Phase 1 must make every repo resolve the same project.
Fix: in both `.gitignore` files replace the line `.876/` with
```
.876/*
!.876/project.json
```
Then `git check-ignore .876/project.json` must print nothing. `876-projects-mobile` needs no change (`.876/` shows as untracked). Editing `/root/projects/876/.gitignore` is outside this checkout, so the orchestrator applies it there.

### F02 (medium) Seed scope change leaves orphaned system-scope artifacts, and nothing handles them
`sdk/src/guidance/seed.ts:~852` moves `projects/planning-folder` and `projects/progressive-docs` from `scopeType: system` to `organization`. `syncSeed` (`apps/api/src/modules/guidance/guidance.service.ts:~981`) looks up `retrievePlatform(slug, scopeType, scopeId)`. Any database that already holds the system-scope rows will get a second, organization-scope artifact with the same slug. The old draft stays beside the new one and can show up in Console and in slug lookups.
Fix: add a test in `guidance.service.test.ts` that seeds an existing system-scope `projects/planning-folder` and asserts the intended outcome. Choose one. Either `syncSeed` archives a system-scope artifact whose slug is in `ORGANIZATION_REQUIRED_GUIDES` when the organization-scope one is created, or the report states explicitly that the old rows are left alone and why that is harmless. Without the test, the behaviour is undefined.

### F03 (low) Wrong remediation text in doctor
`cli/src/integration/doctor.ts` (`case 'differs'`) says `run eight76 guidance sync`. `guidance-sync.ts` has no charter handling (grep `charter` only hits the check at L700-727), so sync does not repair the block.
Fix: change the detail to `AGENTS.md charter block differs from canonical (${charter.canonicalPath}); copy the block from the canonical file`. Update the matching assertion in `doctor.test.ts` if it checks the text.

### F04 (low) Unrequested resolver change with no test of its own
`sdk/src/guidance/resolver.ts:71-78` adds a `sourceMode === 'projects'` tie-break. The Brief asked only for enforcement changes, and `resolver.ts` is owned only for the repoContract/project resolution. The new D01 test in `resolver.test.ts` (`selectGuidanceWinner([repoWorkflow, lockedOrg]...)`) has a project-scope vs organization-scope pair, so rank decides the winner, not the tie-break. The tie-break is therefore untested, and the test name claims coverage it does not give.
Fix: remove the `sourceOrder` code and the `'sourceMode' in artifact` cast from `selectGuidanceWinner`, restoring the original one-line sort. Keep the D01 test only if it passes without the tie-break (it should). Rename it to say it asserts that an organization-locked guide wins over a project-scope guide. If the tie-break is wanted, add a test with two same-rank artifacts that differ only in `sourceMode`.

### F05 (low) Silent fallback in the hook when the manifest is invalid
`cli/src/integration/hook-run.ts:~654-666`: an `invalid` manifest result is mapped to `undefined` and then falls through to `readCredentials(...).projectKey`. A malformed `.876/project.json` is therefore silently replaced by the global credentials project. This contradicts the reader's own contract ("missing or invalid manifests are explicit errors") and the Brief ("never write silently").
Fix: when `manifestResult?.status === 'invalid'`, do not use the credentials fallback. Return without starting a session, and append one line to the hook diagnostic output that the code already uses for hook errors, for example `.876/project.json invalid: <error>`. Add a `doctor.test.ts` case ("hook does not fall back to credentials when manifest is invalid").
Related, for the orchestrator's MCP patch B (`context.ts`): `repoContractFromManifest` returns `'missing'` for a repo with no manifest, and the patch sends that as `repoContract` unconditionally. This is correct. Keep it.

### F06 (low) `optionalRepoFn('resolveProjectId')` hides a missing function
`guidance.service.ts:~139` wraps the new repository function in `optionalRepoFn` with a fallback to `projectBelongsToTenant`, apparently so older test mocks keep working. If the real repository ever lacks the function, key refs like `PROJ` silently get dropped, which is the original bug. `resolveProjectId` is a real export, so the fallback only helps incomplete mocks.
Fix: call `repository.resolveProjectId(tenantId, projectRef)` directly in `resolveTenantProjectId` and delete the fallback branch. Add `resolveProjectId` to the repository mocks in the tests that fail. Also make `resolveProjectId` normalise the key like the doctor does and keep `OR: [{ id }, { key }]`; it already does.

### F07 (info) Charter parity only partly verified
`/root/projects/876` is on a branch without the charter block and `/root/projects/876-projects-mobile` has no block in `AGENTS.md`, so doctor and `guidance check --strict` report `missing-block` there. This is correct behaviour and the report states it. Applying the block is orchestrator-owned and is not a code defect. `canonical` falls back to `normalizeNewlines(canonicalText).trim()` when the canonical file has no markers (`charter-block.ts`, last lines of `checkCharterBlock`). That is lenient. Optional fix: return `present-unverified` instead of comparing against the unmarked text.

## Test quality
- `project-manifest.test.ts`, `charter-block.test.ts`, `doctor.test.ts` and the `guidance-sync` charter cases assert real statuses and exit codes. No change needed.
- `seed-cards.test.ts` asserts `scopeType`, `scopeId` and `enforcement` directly. Good.
- Missing: the F02 and F05 tests above.
