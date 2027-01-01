# Accounts after a change of sign-in

## Objective

When a tool folder is signed in to another account, its readings belong to that account from the next read on, and every reset time is real.

## Scope

- `cli/src/daemon/accounts.ts`: `resolveAccountEntryRef`, `resolveRouteAccount`, `applyDetectedAccounts`, `syncAccountsToApi`
- `cli/src/daemon/quota.ts`: `parseAbsoluteReset`
- `cli/src/daemon/usage-collector.ts` and `usage-snapshot.ts`, where a read chooses its account
- `apps/api/src/modules/delivery/delivery.accounts-repository.ts`: `upsertAccountInstance`

Read D04 and `research/02-identity-terms-and-present-code.md`. This phase goes into `main` by itself, before the larger work.

## Current code

- `resolveAccountEntryRef` computes `input.account.providerAccountId ?? metadata?.providerAccountId`, and the same for `hashIdentity`. The saved id wins. The comment of `resolveAccountRefFromParts` says the opposite: "The identity read from the sign-in decides it". Another path computes the reference from the folder alone, so one folder reports under two references.
- `parseAbsoluteReset` adds a year to a date without one that is not after `now`. Claude Code still prints the old reset for some minutes after it passed.
- `syncAccountsToApi` counts an install whose `accountKey` has no account as `skipped` and logs nothing.

## Target design

### 1. Identity

1. The identity in the tool's own metadata wins over the saved one in every path. There is one function for it, and the reader, the sync and the launch use it.
2. When it differs from the saved one:
   - Look for an account of this machine with that identity. If there is one, move the folder to it.
   - Otherwise make a new account, private to the person, with the folder's label. The old account gets the label "claude2 (earlier sign-in)" only when it has no other folder.
   - Write `accounts.json` in one step, under the existing lock. Keep `planId`, `renew`, `notes` and the keep-alive setting with the old account: they describe that subscription.
   - Log one line with the folder and the first eight characters of both references, never an id or address.
3. A linked account (`linkId`) keeps its rule. When the identity of a linked folder changes, log it and leave the link out of use for that folder.
4. A folder that is signed out keeps its last account.
5. The server moves the instance to the new account, as `upsertAccountInstance` does today. Check that the old account then has no instance from it, and that nobody can move a folder to the private account of another person.

### 2. Reading and identity belong together

Read the identity before and after a read. When they differ, drop the reading and read again next time. The collector has a check for a changed sign-in: extend it to this case.

### 3. Reset times

For a date without a year choose the candidate of last year, this year and next year that is nearest to `now`. A result in the past is returned as it is: the caller then knows that the window has reset. For a time without a date the rule of today stays. Check every caller: one that needs a future time, such as a waiting time, handles a past one itself.

A reset that is further away than the window is long, plus one hour, is not believable. `readClaudeUsage` leaves it out.

### 4. Installs without an account

`eight76 accounts list` and `eight76 doctor` name an install that points to a missing account, with the command that repairs it. The sync logs it once per start.

### 5. Rows that are already wrong

On the first sync after this change the daemon corrects its local file. On the server, readings stay with the reference they have. The account page offers to remove an account without folders (Phase 21). Do not move old readings: nobody can tell which belong to whom.

## Tests to write

- A folder whose sign-in changes to an unknown account, to one that another folder has, and back. Exactly one reference has readings after each step.
- The sign-in changes during a read: no reading is stored.
- "resets Jan 1, 9:20pm (UTC)" read at 21:24 on 1 January 2027 gives 21:20 on that day. "resets Jan 2" read on 31 December gives the next year. "resets Dec 31" read on 1 January gives last year.
- An install without an account is named.

## Out of scope

Email addresses and the history of sign-ins (Phase 10), and every screen.

## Verification

The tests above, the existing tests of `accounts`, `account-consent`, `quota`, `usage-collector` and `usage-snapshot`, and the typecheck of `cli`, `sdk` and the API.

## Deliverables

The code, the tests, a changeset, and `reports/01-accounts-after-a-change-of-sign-in.md`.
