# Account identity and sign-in history

## Objective

The owner sees which email, organization and plan stand behind each folder, when a sign-in ends, and which accounts a folder used before.

## Scope

- New `cli/src/daemon/ai-identity/`, one file per tool; `account-profile.ts` and the identity parts of `accounts.ts` move into it
- `Account`, a new `AccountSignIn`, the accounts service and routes, `apps/api/src/platform/secure-field.ts`
- `sdk/src/accounts.ts`, `eight76 accounts list`, and the account's row in Fleet usage

Read D04, D05, D06 and `research/02-identity-terms-and-present-code.md`.

## Requirements

### 1. Sources

| Tool | Source | Takes |
| --- | --- | --- |
| Claude Code | `claude auth status --json` with `CLAUDE_CONFIG_DIR` | `loggedIn`, `email`, `orgId`, `orgName`, `subscriptionType`, `planTier`, `loginExpiresAt` |
| Codex | `account/read` in the app server session that reads the limits, with `refreshToken: false` | `email`, `planType`, `workspaceName`, `userId` |
| Grok | `_x.ai/auth/info` in the session that reads billing | `email`, `principalType`, `principalId`, `teamId`, organization name. Not the person's name or picture |
| Antigravity | The address in the tool's own log, as today | `email` |
| Others | Nothing, unless their own program documents it | |

- Run a command only when the sign-in changed or a day passed. The stamp from size and time that Grok has today is the pattern: make it general. It never opens the file.
- Parse the answer, take the fields above and drop the rest. The raw answer goes to no log, not even the diagnostic one.
- An unknown or missing field means "not reported", and never a guess from the folder's name.

### 2. One account, one reference

- Claude: the account id together with the organization id, because one person can have a private plan and a Team seat with their own limits. Codex: the user id together with the workspace, else the email address. Grok and Antigravity as today.
- This changes references. `UpsertAccountInput` gets `replacesRef`: in one transaction the server moves folders, limits, history, daily totals, subscriptions, route health and settings from the old reference to the new one, and removes the old account. Both must belong to the same owner. When both have a limit with the same key, the newest wins. Sending it again changes nothing.
- Codex has a reference made by chance for each folder today. With `replacesRef` the same account on two machines becomes one.
- Two people who report the same provider account have two records, each private to its owner.

### 3. Storage

- `Account`: `emailSealed`, `emailHint` (the masked form), `organizationName`, `signInEndsAt`, `identityReadAt`. `displayName` becomes the name a person gives.
- `AccountSignIn`: tenant, machine, tool, folder, account, `firstSeenAt`, `lastSeenAt`, `endedAt`, `endReason` (`signed-out`, `changed`, `removed`). One open row per folder. It is written at level 3 only, and kept until the person deletes it.
- The reason "signed out" comes from `loggedIn: false` or the tool's own refusal. A failed command is not a sign-out.

### 4. Who gets what

`GET /delivery/accounts` and the fleet read return `email` only when the request is made by the owner as a person. Everyone else gets `emailHint`. Agents, service keys and the daemon get the hint, also when they act for the owner. The usage summary, which a browser keeps for a day, holds the hint only.

### 5. Shown

```text
claude3   Signed out since Tuesday
          Last: r…@example.com · Claude Pro · Example Org
          Before: m…@example.com until 12 December
```

- `eight76 accounts list` gets the columns FOLDER, ACCOUNT, PLAN, SIGN-IN. `--show-email` prints full addresses, only in a terminal and only for the owner on their own machine, from the tool and not from the server.
- A sign-in that ends within 7 days says so.
- When two folders are signed in to the same account, both say it: "Same account as claude".

## Out of scope

The account page (Phase 21) and notices (Phase 22).

## Verification

- Each tool with a made-up answer: signed in, signed out, a field missing, text around the JSON, a time limit.
- `replacesRef`: limits on both sides, twice, another owner, halfway broken.
- Access: owner, member, administrator, agent of the owner, service key. The full address is in none of the last four answers.
- A search of the written logs and of the database rows of a test for the plain address finds nothing.
- Typecheck of every package.

## Deliverables

The code, the migration, the tests, a changeset, and `reports/10-account-identity-and-sign-in-history.md`.
