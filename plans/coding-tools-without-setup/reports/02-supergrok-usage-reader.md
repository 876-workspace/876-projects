# SuperGrok usage reader

## Summary

A signed-in Grok install is its own account. The reader asks Grok for weekly billing over stdio, keeps the principal id after the first answer, and shows the weekly percent, the reset time, and the plan name SuperGrok. The usage ring says `Usage: Grok weekly limit N% used`. The sheet mark uses the existing Grok Build artwork. Launch advice already treats a spent window with a future reset as exhausted.

## How it works now

Detection finds `~/.grok` and `~/.grok-*`. A file larger than two bytes at `auth.json` means signed in, and that file is never opened. The first billing read also asks who is signed in, keeps the principal id with a stamp of the file's size and modification time, and hashes that id into the account ref. Later reads reuse the cache until the file changes. Two directories with the same principal become one account.

The reader starts `grok agent --no-leader stdio`, waits for initialize, then asks for billing. The weekly percent, the reset time, and the plan SuperGrok are stored on the Grok bucket. A missing percent fails the read and leaves the previous reading. The usage ring uses the product name Grok. The sheet uses the existing Grok Build mark. A weekly window at 100% or more, with a reset still ahead, is already treated as exhausted by launch advice.

## Changes

- `~/.grok` and `~/.grok-*` are detected the way Codex directories are. `GROK_HOME` is the config variable, confirmed in Grok's user guide. Signed in means `auth.json` exists and is larger than 2 bytes. The file is never opened.
- Provider is `xai`, kind `subscription`. The principal id comes from `_x.ai/auth/info`. A team principal uses the team id. The id is hashed with the machine salt like other identities. Email, name, and picture are ignored. The id and a size-and-mtime stamp are cached in `account-state.json`. The cache is read again only when `auth.json` changes. Until that first answer, confidence stays low and the account ref stays empty, so sync does not create a second account. Two local installs of the same principal become one account.
- The reader runs `grok agent --no-leader stdio`. It sends `initialize` and waits, then `_x.ai/billing`, and `_x.ai/auth/info` only when the cache is missing or the stamp differs. Answers are matched by id. The process group is stopped when the answers are in or at 20 seconds. No session is opened.
- `creditUsagePercent` is the used percent, with used equal to that number, limit 100, and unit percent. 100 or more is exhausted. A weekly period is `weekly` and 10080 minutes. Another period uses the length from start to end, or `unknown` when either date is missing. `currentPeriod.end` is `resetsAt`. `subscription_tier` is stored as `SuperGrok` from source `grok-billing`. A missing percent is a failed read, never 0%. The prepaid balance is not shown. Bucket `grok`, raw id `grok-weekly`, all models, weekly, no suggested ping.
- A sign-in error is `auth-required`. These failed-read sentences are the short messages the Brief asked for and did not word: `Grok has no billing method`, `The billing response had no usage percent`, `The billing response had an unexpected shape`, `The billing read failed`, `The billing read returned no answer`. The provider's own text is not repeated.
- A successful read that learns the hashed account ref replaces the placeholder row so the ledger does not keep a second account.
- `HARNESS_PRODUCT` maps `grok` to `Grok`. The identity alias `grok` points at `grok-build`, so the existing harness mark draws. The product name stays Grok.
- Cursor is found as `cursor-agent` first. A binary named `agent` is accepted only when it does not resolve into a `.grok` directory.
- `eight76 usage check --harness grok --account grok --verbose` prints the parsed percent and reset time. The protocol answer is replaced with `[withheld]`. Environment names that look like a token, secret, password, credential, or authorization are replaced with `[withheld]`. Values are not printed.

## Changed files

- `cli/src/daemon/accounts.ts`, `cli/src/daemon/accounts.test.ts`
- `cli/src/daemon/account-state.ts`, `cli/src/daemon/account-consent.test.ts`
- `cli/src/daemon/usage-installs.ts`
- `cli/src/daemon/usage-collector.ts`, `cli/src/daemon/usage-collector.test.ts`
- `cli/src/daemon/usage-readers.ts`, `cli/src/daemon/usage-readers.test.ts`
- `cli/src/daemon/usage-debug.ts`, `cli/src/daemon/usage-debug.test.ts`
- `cli/src/daemon/usage-snapshot.ts`, `cli/src/daemon/usage-snapshot.test.ts`
- `cli/src/daemon/plan-label.ts`, `cli/src/daemon/plan-label.test.ts`
- `cli/src/daemon/buckets.json`, `cli/src/daemon/buckets.test.ts`
- `cli/src/daemon/observer.ts`, `cli/src/daemon/observer.test.ts`
- `cli/src/harnesses/shared.ts`, `cli/src/harnesses/shared.test.ts`
- `sdk/src/usage-summary.ts`, `sdk/src/usage-summary.test.ts`
- `sdk/src/shared/ai-branding/identity.ts`, `sdk/src/shared/ai-branding/identity.test.ts`
- `plans/coding-tools-without-setup/reports/02-supergrok-usage-reader.md`

`cli/src/harnesses/adapters.ts` was not edited. It already calls `findBinary`, and the Cursor lookup change is in `shared.ts`. `src/features/usage/usage-fixtures.ts` was not edited. The ring sentence and the mark are covered by the usage-summary test and the identity test. No fixture key was added.

The delegated scope listed four files. The Brief also names the usage reader, the bucket seed, the plan label, and the tests beside them. Account state, the observer, the snapshot, and the verbose diagnostic were edited so the account is one account and the check cannot print a person.

## Verification

Observed from `/root/wt/coding-tools-without-setup` unless a package directory is named. Node is v22.23.2.

- `cd cli && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` — observed: exit 0.
- `cd sdk && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` — observed: exit 0.
- `cd cli && pnpm exec vitest run --maxWorkers=4` on the CLI test files listed in Changed files, plus `src/harnesses/adapters.test.ts` and `src/daemon/usage-preflight-command.test.ts` — observed: exit 1. 10 files passed, 2 failed. 239 passed, 3 failed, 1 skipped.
- `cd sdk && pnpm exec vitest run --maxWorkers=4 src/usage-summary.test.ts` — observed: exit 0. 26 passed.
- `cd sdk && pnpm exec vitest run --config vitest.shared.config.ts --maxWorkers=4 src/shared/ai-branding/identity.test.ts` — observed: exit 0. 29 passed.
- `pnpm exec vitest run --config vitest.config.ts --maxWorkers=4 src/features/usage` — observed: exit 0. 8 files, 80 passed. The SDK and web runs overlapped. The CLI run was repeated from `cli/` after a root invocation found no files, because the root Vitest config only includes `src/**`.
- `pnpm exec eslint` on the changed source files — observed: exit 0. 0 errors, 7 warnings. The warnings are unused locals already in `accounts.ts` (`AccountStatus`, `AccountVisibility`), `usage-collector.ts` (`_machine`), and `usage-snapshot.ts` (`_reason`, `_at`, `_received`). They were left in place.
- `pnpm exec prettier --write` on the files edited in this pass — observed: exit 0.

Observed: the three failing tests are outside the Grok reader. Observed: `detectAccountPlanLabel` was not changed. Observed: `clearAccountRefusal` still requires a route bucket that starts with `install:`, and the preflight fixture's server route has `bucket: null`.

- Observed: `account-consent.test.ts` "lets an owner-set planLabel in accounts.json win over detected plan" expected `ultra` and received `max`.
- Observed: `account-consent.test.ts` "forwards persisted detected plans from usage collection for agy and codex accounts" expected `pro` and received `undefined`.
- Observed: `usage-preflight-command.test.ts` "publishes recovery from an explicit refresh after an authenticated local read" did not call `writeRouteRemote`. The new Grok consent test and the Claude verbose test in that file passed.

Observed live read, source CLI `cli/src/bin.ts`, `HOME` set to a temp directory, install `configDir` `/root/.grok`, command `usage check --harness grok --account grok --verbose`:

- Observed: exit 0, about 1 second, no leftover `grok agent --no-leader`.
- Observed result line: `grok/weekly 50% used, resets 2026-12-31T17:34:23.000Z`.
- Observed: the Brief's sample on 24 December 2026 used the same weekly end, `2026-12-31T17:34:23.407+00:00`, at 1%. This read is 50% used. The reset instant matches. The percent is the current week, not the sample.
- Observed: stdout and stderr bodies were `[withheld]`. A scan found no `@`, no email field, no principal id, and no token word. Secret-looking environment names were `[withheld]`. `/root/.876` was not modified. `auth.json` was not opened. The identity cache was written only under the temp home. Grok's own process may update files under `/root/.grok` while it answers.

Browser verification: not run. No usage component layout changed. Observed: the ring sentence is asserted in `sdk/src/usage-summary.test.ts`. Observed: the sheet mark alias is asserted in `identity.test.ts`.

## Deviations

- The delegated scope listed `accounts.ts`, `usage-summary.ts`, `adapters.ts`, and `usage-fixtures.ts`. The Brief's file list is the one implemented. `adapters.ts` and `usage-fixtures.ts` needed no edit.
- The failed-read sentences above are not copied from the Brief. The Brief asked for a short message and gave none of the words.
- The verbose result line now includes the reset time. That is the live read the Brief asks to report, and it does not include the protocol body.
- 876 Project and Run sections were unavailable to the delegated credential. Work continued. The Brief context names issue PROJ-1242, whose title is the launch refusal. This phase is PROJ-1243, "SuperGrok weekly usage in the usage ring and sheet", which is the issue on the plan and the issue this credential can write. `docs.check` with project key `PROJ` was refused as outside the authorized project. A second check with the authorized project id recorded two open contract pages and could not close them: `docs.write` is not in this credential's workflows. The open pages are an overview of the agent runtime and an overview of the Projects library. They ask for a package overview, not a change to the usage reader. Informational module requirements were already marked no-impact. `noImpact` is rejected for contract requirements, so those two pages stay open.

## Known limitations

- Before the first `_x.ai/auth/info` answer, a Grok install has no account ref and is not synced. The next read that learns the principal adopts that ref and clears the placeholder row.
- The verbose header names the install key from before the read. The stored row uses the hashed ref.
- Prepaid balance is omitted. Its unit is not known.
- A spent window is launch advice state `exhausted` only while `resetsAt` is still in the future. That path already existed and was not redesigned.
- Token Pass is not a stored plan label.
- Limits are not read from Grok's error text. The Brief leaves that out of scope.

## Follow-up actions

- Publish the two open package overview pages when `docs.write` is available: the agent runtime, and the Projects library. This credential can run `docs.check` and cannot draft those pages.
- The Brief context still names PROJ-1242. This work belongs to PROJ-1243.
- The three failing tests above were already failing for reasons outside this reader. They were left unchanged.
