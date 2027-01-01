# Findings: Launches without a limit on workers

Line numbers are those of this branch.

## 1. Model rules stop working when the settings cannot be read (security)

- Where: `apps/api/src/modules/preferences/preferences.service.ts:329`, `resolveForProject`; `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts:744`, the call before the depth check; `cli/src/daemon/delegations.ts:280`, `fetchDelegationPreferences`.
- What is wrong: `resolveForProject` catches every error, logs nothing and returns an empty list. The launch then runs with `EMPTY_DELEGATION_RULES`: no denied models, no allowed list, no Brief size limits. The daemon does the same when its read of the settings fails, and its comment calls that intended ("fail open"). An organization that denies a model would see that model work on its project after a short database or network fault, and nothing records it. The depth limit still holds through the Run.
- What should happen: a launch that cannot read its rules is refused as temporary, or at least logged and shown on the session.
- Read only. Sure about the code path. Not confirmed: whether the separate execution policy check (`checkDelegation`, `policyEligibility`) covers some of the same models. An organization with a denied model and a failing settings read would settle it.

## 2. Locks of the edition are dropped on an error (security)

- Where: `apps/api/src/modules/preferences/preferences.service.ts:72`, `loadLocks`.
- What is wrong: an error of the policy provider gives an empty list of locks without a log line, so a value that the edition locks falls back to the stored one for that read. An administrator would notice it.
- What should happen: the read fails, or the last known locks are used, and the error is logged.
- Read only. Sure about the fallback. Not confirmed: whether a provider in use can fail; the hosted provider's code would settle it.

## 3. One unknown key refuses a whole read of settings

- Where: `apps/api/src/modules/preferences/preferences.service.ts:82`, `list`; `cli/src/daemon/delegations.ts:280`.
- What is wrong: with `keys`, one key that the API does not know refuses the whole answer. The daemon asks for about ten keys at once and treats the refusal as "no rules" (finding 1). So each removed setting switches off the model rules, the feature settings and the agent types of every daemon that is older than the API. This phase removes a key, see "Release" in the report.
- What should happen: the daemon does not start a worker without its rules.
- Read only. Sure.

## 4. A task shows "completed" although one of its workers was killed

- Where: `apps/api/src/modules/run-tasks/run-task.serializers.ts:37`.
- What is wrong: the order of worker states does not name `killed` and `quota-exhausted`. With a completed worker first and a killed one second, `workerStatus` is `completed`. The live to-do list shows that word to the person who watches the Run.
- What should happen: both count as ended without success, before `completed`.
- Ran: called the function with one completed and one killed worker, see the report. Sure.

## 5. An import of a plan can stop halfway

- Where: `apps/api/src/modules/delivery/delivery.plan-import.ts:408`, `moveExecution` and its caller.
- What is wrong: a report that says `complete` for an Execution that 876 holds as `killed`, `interrupted` or `canceled` asks for a change that `canTransitionExecution` refuses. Without `lastImportedAt` the import returns that error in the middle, after it has already written the plan, phases and Briefs. The author sees a failed import and half of the changes.
- What should happen: a `conflict` entry for that report, as for a `running` one, and the rest is imported.
- Read only. Fairly sure. An import with a killed Execution and a finished report, against the database, would settle it.

## 6. Two spellings of one stored status

- Where: `apps/api/src/modules/agent-sessions/agent-session.repository.ts:730`, `:744` and `apps/api/src/modules/delivery/delivery.execution-sweep.ts:110` store `cancelled`; `:906-920` of the first file and the delivery code store `canceled`.
- What is wrong: each new reader has to know both. The limit on workers counted ended sessions for this reason.
- What should happen: one spelling is stored, with a migration of the old rows and a check in the database.
- Read only. Sure.

## 7. A first install warns about a missing command

- Where: `mcp/package.json`, dependency on `@876/agent-runtime`.
- What is wrong: `pnpm install` in a fresh clone prints "Failed to create bin at mcp/node_modules/.bin/eight76", because `cli/dist/cli.js` does not exist before a build. The link stays missing until the next install.
- What should happen: the command points to a file that is in Git.
- Ran. Sure about the warning. Not confirmed: whether anything uses the link.

## 8. The database check fails on the base branch

- Where: `apps/api/prisma/schema`, `ReminderOffset.retryAt`; `scripts/check-database-schema.mjs`.
- What is wrong: `pnpm check:database` reports one new violation, a `DateTime` without `@db.Timestamptz(3)`. This phase changes no schema. `pnpm typecheck` runs that check first, so it stops before any type is checked, also in the "verify" job.
- What should happen: the column gets the type and a migration.
- Ran. Sure.

## 9. Three database tests fail on the base branch

All three fail the same way on `310d68bf` without this phase, each time. Ran. Sure that they fail; the causes are not confirmed.

- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.settlement.integration.test.ts:332`, "keeps a finished item finished when the agent reports late": a late report of a cloud agent is there twice, one is expected. A person who reads the session may see the report doubled. Not confirmed: whether the service writes two or the test is out of date; the two stored rows would settle it.
- `apps/api/src/modules/agent-sessions/__tests__/session-tree.integration.test.ts:258`, "never keeps a revision when time alone changed the answer": two reads of a session differ under the same revision. A reader that compares revisions, such as the live view, can keep an old answer. Not confirmed: which field differs; a diff of the two answers would settle it.
- `apps/api/src/modules/agent-sessions/__tests__/live-records.integration.test.ts`, "answers level 1 of the example within its size": the answer has 6,007 characters and 6,000 are allowed.
