# The sign-in decides which account it is

## Context

People sign a tool folder out and in again with another account. `resolveAccountEntryRef` in `cli/src/daemon/accounts.ts` prefers the `providerAccountId` that was saved in `accounts.json` when the folder was first found. After a change, readings of the new account are stored under the old one, and a second copy is stored under a reference that no account has. The screen shows that one as a raw hash.

## Decision

- The identity that the tool reports now decides the account. A saved id is only the last one seen.
- A folder is a place, and an account is a customer relation. When the identity of a folder changes, the folder moves to the other account. The old account stays, without that folder.
- Each change is kept as a row: folder, account, first seen, last seen, and why it ended.
- The label a person gave belongs to the folder ("claude2"). The account has its own name: email, organization, plan.

## Rationale

People know a folder by its short name and an account by its email. Mixing the two causes the confusion that this plan is to end.

## Alternatives considered

- **Ask the person after each change.** The tool already knows the answer.

## Consequences

"Which account was claude3?" has an answer from the day this is live. Older changes cannot be recovered.
