# Provider account identity and plan detection

Issue: PROJ-1046 · Report: `plans/ai-usage-ring-reliability/reports/01-provider-account-identity.md`

## Objective

One provider account has one reference on every machine, its plan follows what is detected, and the fleet read leaves out accounts that no longer exist. Follow D01, D02 and D03.

## Scope

- `cli/src/daemon/accounts.ts`, `cli/src/daemon/accounts-command.ts` and their tests
- `sdk/src/accounts.ts`, `sdk/src/usage-summary.ts` and their tests
- `apps/api/src/modules/delivery/delivery.quota-windows.ts` and its tests

## Requirements

### 1. Reference format

In `sdk/src/accounts.ts:47`, `accountRefInputSchema` accepts any 1 to 200 characters. First search every use of it and every place that writes an account reference (`grep -rn "accountRefInputSchema\|computeAccountRef\|computeInstallAccountRef\|computeLinkedAccountRef" sdk cli apps mcp`). Confirm in `sdk/src/agent-daemon/account-ref.ts` that all three produce 64 lowercase hex characters. Then add:

```ts
export const ACCOUNT_REF_PATTERN = /^[0-9a-f]{64}$/
export const isAccountRef = (value: string | null | undefined): value is string =>
  typeof value === 'string' && ACCOUNT_REF_PATTERN.test(value)
```

Make the input used to create or update an account or an account instance require this pattern, with the message `accountRef must be the full 64-character reference.` Keep the looser schema for reads, deletes and route parameters, so a malformed stored record can still be found and removed. Update test fixtures that use short references on write paths.

### 2. Identity before saved reference

`resolveAccountRefFromParts` (`accounts.ts:514`) starts with:

```ts
if (input.explicitAccountRef) {
  return { accountRef: input.explicitAccountRef, confidence: input.confidence ?? 'high' }
}
```

Replace it with this order. `saved` is `explicitAccountRef` when `isAccountRef` accepts it, otherwise `null`.

| Salt | Kind | Identity read | Saved valid | Result |
| --- | --- | --- | --- | --- |
| no | any | any | yes | saved |
| no | any | any | no | `null` |
| yes | install | any | any | computed install reference |
| yes | other | yes | any | computed from identity |
| yes | other | no | yes | saved |
| yes | other | no | no | the existing install-scoped fallback, low confidence |

`resolveAccountEntryRef` (`accounts.ts:1382`) skips the sign-in file when `readMetadata` is false for every harness except Codex. For Claude, the account id is not a secret and the reference sent is a salted hash, so also read it when `readMetadata` is false. Keep email behind the setting: Antigravity identity is an email, so it stays gated.

`linkId` handling stays first and unchanged.

When a saved reference is ignored because it is malformed, log once per account per process: `accounts: ignoring the saved reference for <accountKey>; it is not a full reference`. Never log the value.

### 3. Commands

- `accounts-command.ts:254` and `:794` print `accountRef.slice(0, 12)`. Print the full reference.
- `accounts add --account-ref` (line 315) refuses a value that fails `isAccountRef`, exits 1 and prints the message from step 1.

### 4. Plan name

`accounts.ts:1715` sends `account.planLabel ?? detectedPlanLabel`. Send `detectedPlanLabel ?? account.planLabel`. Keep the outer condition and the `planId` line. Check `delivery.accounts-service.ts` `upsertAccount`: a chosen `planId` must still win over a label on the server.

`keepalive.ts:559` and `accounts-command.ts:192` also read `planLabel`. Read both and change them only if they would now disagree with what was sent.

### 5. Accounts that no longer exist

In `buildGroupedAccounts` (`delivery.quota-windows.ts:242`), `dropOrphanReadings` leaves out references that have old readings and no account row. Rename the option `dropAbandoned` and extend it. Leave out a reference when all are true:

- no matching account row has an instance
- no matching row has `kind === 'api'` or a `planId`
- it has no window observed within `ORPHAN_READING_MAX_AGE_SECONDS`
- `includeDisabled` is not set

`listAccounts` already excludes instances on retired machines, so accounts seen only on a retired machine leave the list too.

### 6. Tools without limits

In `sdk/src/usage-summary.ts`, add to `FleetUsageAccount`:

```ts
/** True for a tool that has no usage limits, such as OpenCode with free models. */
unlimited: boolean
```

In `summarizeUsage`, take the accounts with `kind === 'install'` and no uncleared window, group them by harness key, and emit one entry per group: `accountRef` of the first by sort order, `name` and `productName` both the harness display name, `planName: null`, `worstPercent: null`, `limits: []`, `unavailable: null`, `unlimited: true`. Use the existing harness name source (search `sdk/src/shared/ai-branding`); do not hardcode a second name map. Unlimited entries never affect `ring`, `headline` wording about being on track, or `providers`. Sort them last. Every other entry has `unlimited: false`.

## Constraints

- No version fields, compatibility aliases or adapters.
- Do not put a real account id, email address or full real reference in a test or a report. Build references with `'a'.repeat(64)`.
- Do not change how launches choose an install.

## Out of scope

Editing files on the machines. The runbook covers that.

## Verification

Add these tests:

| File | Case | Expected |
| --- | --- | --- |
| `cli/src/daemon/accounts.test.ts` | each row of the table in step 2 | as in the table |
| same | two machine ids, same identity, one with a 12-character saved reference | same reference |
| same | saved label `Free`, detected `Google AI Pro` | sends `Google AI Pro` |
| same | saved label, nothing detected | sends the saved label |
| `cli/src/daemon/accounts-command.test.ts` | `--account-ref` with 12 characters | exit 1 and the message |
| `delivery.quota-windows` tests | subscription account, no instance, no window | left out; kept with `includeDisabled` |
| same | `api` account, no instance, no window | kept |
| `sdk/src/usage-summary.test.ts` | two OpenCode installs and one Claude account | two entries, OpenCode last with `unlimited: true`, ring from Claude |
| same | only OpenCode | ring percent `null`, one entry |

Run, from the repository root:

```bash
pnpm --filter @876/projects exec vitest run src/usage-summary.test.ts
pnpm --filter @876/projects typecheck
pnpm --dir cli exec vitest run src/daemon/accounts.test.ts src/daemon/accounts-command.test.ts
pnpm --dir cli typecheck
pnpm --filter @876/projects-api exec vitest run src/modules/delivery
pnpm --filter @876/projects-api typecheck
```

## Deliverables

- The code and tests above
- The report, with the exact results of each command
