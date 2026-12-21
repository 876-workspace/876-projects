# Report: Zero API typecheck errors

Brief `01-zero-api-typecheck-errors` (Issue PROJ-1130). Status: **partial**. Typecheck is clean by a per-file check, but two stale tests that predate this work still fail, and a literal `tsc --noEmit` could not run here.

## What changed

No commits. All edits are in the working tree on `fix/projects-api-typecheck`: 70 modified files, plus new `apps/api/src/types/hosted-provider-package.d.ts`.

### Errors fixed by module (apps/api/src)

- **providers**: removed the misplaced `@ts-ignore` in `hosted-package.ts`. The optional package `@876/projects-provider-876` is now declared by the ambient module `types/hosted-provider-package.d.ts`.
- **agent-sessions**: `identityPatch` and `activityColumns` return `Prisma.ExecutionUncheckedUpdateInput` (checked and unchecked inputs were mixed).
- **behaviour**: `Set<TeamFlag>`.
- **code**: `v.run?.issueId`, because a Verification's run is nullable.
- **coordination**: `draft-context.service.ts` guards a null `row.run`.
- **docs**: `listRunDecisions` (real bug, below).
- **guidance**: `findRepositoryMeta`, three logger calls and the `locked`/`protected` create fields (below).
- **issues**: `IssueTransactionClient` is now `Prisma.TransactionClient`. The old `Omit` removed `$transaction`.
- **delivery**: about 110 errors. They fell into three groups: nullable `Verification.runId` and `Issue.projectId`, zod output types with defaults applied, and stale property names. The fixes are in the bug list and the choices below.
- **preferences, projects, releases**: logger argument order, a nullable run on a Verification, and a nonexistent `projectId` filter (below).
- **reviews**: the controller reads route params through a zod-validated `routeParam`. `nowSec` is a bigint (`toDbUnixSeconds(nowUnixSeconds())`) in the service, machine and escaped modules.
- **templates**: the identity principal is checked with `identity?.principal &&`.
- **tenants**: `public-sharing.service.ts` narrows the union with `mode !== 'approved-lead-teams'`, which behaves the same.
- **work-structure**: `goal-list.repository.ts` types `pageConditions` as `Prisma.GoalWhereInput[]`.
- **sdk**: `sdk/src/contracts.ts` now exports the `Attribution`, `CommitRecord` and `PathAttributionItem` types. They were defined but never exported, and `delivery.attribution.ts` imports them. This is additive and adds no runtime change.

### Tests

Fixtures and mocks now follow current types, with no `as any`, `@ts-expect-error` or `@ts-ignore`. The main groups:

- **Inputs through schemas**: inputs are parsed through their zod schemas (`executionReviewSubmitSchema`, `guidanceResolveInputSchema`, `guidanceApplicabilitySchema`).
- **Stale fixture fields**: a full `StatusUpdate` row replaces a cast, and fields that no longer exist are removed.
- **Result narrowing**: `resolveOk` helpers narrow service results.
- **`docs.*.routes.test.ts`** (approval, gaps, reads, why): the raw `IncomingMessage`/`ServerResponse` helpers did not typecheck against Express. They now use `supertest`.
- **Stale route-test mocks fixed on the way**: these route tests had 15 failures before I touched them. The mocks stubbed `projectMember.findFirst`, but production calls `projectMember.findMany` and `projectTeam.findMany`. `docs.gaps.routes.test.ts` also had a policy mock that returned `[]`. I fixed these so all 44 docs route tests pass.
- **`agent-session.service.test.ts`**: the expected `machine.findMany` where now includes `retiredAt: null`. This test was already failing.
- **`reviews.repository.test.ts`**: the `updateFindingWithRemediation` input and expected data now carry `updatedByUserId` and `updatedByExecutionId`, which production already writes.
- **`delivery.accounts.test.ts`**: the mock parameter `use` is renamed `run` to clear an ESLint `react-hooks/rules-of-hooks` error that predated this work.

## Production bugs found and fixed

Each is a place where the types showed the code did not do what it appeared to do.

1. `docs.changes.repository.ts` `listRunDecisions` selected a nonexistent `displayId`. It now selects `number` and formats it with `formatProjectDecisionNumber`.
2. `guidance.repository.ts` `findRepositoryMeta` selected a nonexistent `Repository.fullName`. It now reads `githubConnection.fullName` and returns the same shape.
3. Logger calls with swapped arguments (pino takes `(obj, msg)`): `guidance.service.ts` (3), `delivery.decision-references.ts` (2), `delivery.context-service.ts`, `preferences.service.ts` (2). The error objects were being dropped.
4. `releases/release-notices.ts` filtered `changeEntry` by a nonexistent `projectId`. A try/catch swallowed the error, so coverage detection never worked.
5. `delivery.context-service.ts` recorded guidance exposure with `runData?.harnessKey`, which does not exist. It now uses `executionRow?.harnessKey`. The `systemGuidanceSeed` lookup compared ids that could never match, so it now compares `artifact.slug`.
6. `delivery.access-service.ts` used `issue.data.key ?? input.issueId` for the notice text. It now uses `issue.data.identifier`.
7. `delivery.execution-service.ts` `retrieveCheck` and `updateCheck` called `resolveRun(null)` for Verifications on non-Run subjects, which Prisma rejects. They now guard a null run: `retrieveCheck` falls back to `'allowed'` reuse and `updateCheck` returns `projects/run-not-found`.
8. Delivery events wrote a literal `null` into a Json column. `deliveryEventCreateInput` maps it to `undefined`, and `delivery.repository.ts` uses it at the two direct write sites.
9. `delivery.worker-authorization.ts`: a null `Issue.projectId` now fails closed in `canReadIssue`, `canWriteIssue` and `allowedIssueRead`.
10. `delivery.schemas.ts` had a duplicate `TERMINAL_RUN_STATUSES` that omitted `failed`. It collided with the canonical one in `delivery.lifecycle.ts` through `export *`, so I removed the duplicate.
11. `guidance.instruction-archive.ts` created a repository without `locked` and `protected`. It now sets both to `false`, matching the Prisma defaults.

## Choices to review

- `delivery.plan-import.ts` maps the effort `'off'` to the canonical `'none'`. The raw value is still kept in `rawReasoningEffort`.
- `delivery.brief-snapshot.ts` now builds its second `resolveGuidanceService` input with `guidanceResolveInputSchema.parse`, so schema defaults apply. This is a small runtime change.
- `IssueTransactionClient` is now the full `Prisma.TransactionClient`.
- SDK type export and the ambient module declaration, as above.

## Left, needs a decision or a rewrite

Neither failure was caused by this work. I ran the untouched HEAD version of each test and it fails the same way.

1. `src/http/__tests__/review-11-route-access.test.ts`, S3 test (`buildWorkItemsCsv passes readableTeamIds…`): `prisma.$queryRaw is not a function`, from `readClosedFeed` in `home-dashboard.closed-feed.repository.ts`. Main commit 3c968345c moved the dashboard closed feed to SQL, so the test's `issuesList` call-count and filter assertions are stale. **Choice needed:** how the guest and Team filter should be asserted against `readClosedFeed`.
2. `src/modules/software/__tests__/software.system-map.test.ts`, "excludes private projects for a non-member person actor": `Cannot read properties of undefined (reading 'findUnique')` at `project-access.ts:803` (`prisma.tenant.findUnique`). The test's `../../../db/index.js` mock lacks `tenant`, and the directory-identity lookup in `ensureDirectoryIdentity` now needs it. **Choice needed:** which identity fixture the test should provide. I did not guess at the access model.

## Checks

| Command                                                                                                           | Result                                                                                                           | Observed             |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------- |
| `pnpm generate` in `apps/api`                                                                                     | exit 0                                                                                                           | observed             |
| `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit`                                                   | killed with SIGKILL. The worker cgroup has a 4.36 GB memory limit and the Prisma client is about 51 MB of types. | observed, not usable |
| `/tmp/tsc/check.cjs` per module (TS API, real `tsconfig.json`, semantic and syntactic diagnostics for every file) | 0 errors in every module and in the top-level files; see below                                                   | observed             |
| vitest on 54 files (every changed test file and the tests beside each changed production file)                    | 52 files pass. 2 fail, both described under "Left".                                                              | observed             |
| vitest on the four `docs.*.routes` files                                                                          | 44 of 44 pass                                                                                                    | observed             |
| `prettier --write` on the 71 changed files                                                                        | clean                                                                                                            | observed             |
| `eslint` on the changed `apps/api` files                                                                          | 0 errors, 12 warnings. They are unused-variable warnings on code I did not add.                                  | observed             |
| `pnpm check:instructions`, `docs.check`                                                                           | not run, because no routing, skill or docs paths changed                                                         | not run              |

The per-module check covers `src/providers`, the top-level source files and every directory under `src/modules`. The root config files (`tsup.config.ts`, `prisma.config.ts`, `vitest.config.ts` and the ten `vitest.*-db.config.ts`) were checked separately and gave zero errors.

Final per-module result after the last edit: `src/providers`, the top-level source files and all 66 module directories report `errors=0` (about 1,500 files). Eight checks were SIGKILLed by the shared memory limit on the first run (behaviour, metrics, plan-artifacts, portal, preferences, templates, time and workspace-announcements). All eight were re-run on their own and finished with `errors=0`. The check, with the temporary files, is not in the repository.

## Notes

- No commits, pushes, migrations or database writes. Temporary files are in `/tmp/tsc`, outside the repo.
- `plans/projects-api-typecheck/manifest.json` was already untracked before this run.
