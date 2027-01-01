# Permission levels and the page of what is read

## Objective

A person decides for each machine and account what Projects may collect, sees beforehand what that is, and can take it back.

## Scope

- `cli/src/daemon/machine.ts` (the `fleet` part of its configuration), `accounts.ts`, `index.ts`, `setup`, and a new `cli/src/daemon/account-permissions.ts`
- `Account` and `Machine` in the schema, the accounts service and routes, and the heartbeat's answer
- A new page, Settings → AI accounts and privacy, beside `src/app/(app)/settings/personal-agents`

Read D05, D06 and D08. Phase 1 comes first.

## Requirements

### 1. Levels

- `fleet.level` (0 to 3) in the machine's configuration replaces `readSignInFiles` and `showAccountNames`. `fleet.readKeyFiles` holds the one permission that is left over: to use an API key from a tool's own file (D01). Move the old values as D05 says, in one step.
- `Account.level` can be lower than the machine's. The lower one counts.
- One function decides: `mayCollect(machineLevel, accountLevel, what)`, with `what` as `usage`, `identity` or `discovery`. Each place that reads for an account calls it first. A reader does not start at level 0, and no identity command runs below 2.
- The server stores the level it was told and refuses fields above it with a clear error.

### 2. Asking

`eight76 setup`, and `eight76 accounts privacy` at any time:

```text
Found on this machine: Claude Code (5 folders), Codex, Grok (2), Antigravity (4), OpenCode

What may Projects collect?
  1  Usage       limits, resets, balances, plan name
  2  Identity    also email, organization and when the sign-in ends
  3  Discovery   also finds new tools and remembers which folder used which account
  0  Nothing
```

- The list shows folders, and nothing was opened or sent before the answer. Without a terminal the level stays as it is, or 0 on a new machine.
- `--level <n>` answers it in a script. `eight76 accounts privacy --account claude3 --level 1` sets one account.
- After the answer it prints an example of what will be sent, with the person's own values, and sends after "Continue? [Y/n]".

### 3. Lowering and deleting

- From 2 to 1: the server deletes the address, organization and end of the sign-in of these accounts in the same request, and keeps the limits.
- From 3 to 2: the history of sign-ins is deleted after a question, because it cannot come back.
- To 0: reading stops. The person chooses whether the history of limits stays.
- In the app, lowering works at once and reaches the machine with the next heartbeat. The server refuses what an old daemon still sends. Raising in the app is possible for the owner of the machine and reaches it in the same way.

### 4. The page

For each machine: its level, and a table of accounts with: name, level, what is stored, the exact commands and addresses that are used (from the registry's `calls`), the class of the source, and the last run with its result. Each row can be lowered, paused or forgotten. Above the table one sentence: "Projects never reads your passwords, browser or sign-in tokens, and none of this is used for analytics."

Members see only their own accounts there. Administrators see that an account exists and its owner, and not what it is called by its provider.

### 5. Telemetry

No product event, error report or trace may hold an address, an account reference, an organization or a folder path. Add a check at the one place where events leave, with a test that puts each of these into an event. When `DO_NOT_TRACK` is set to 1, the command line tool and daemon send no product events at all. Usage readings are the product and are not affected.

## Constraints

A machine with an old daemon must not lose its readings: the API accepts its requests until it is rebuilt, and treats it as the level that its old switches meant.

## Out of scope

Reading email addresses (Phase 10) and finding new tools (Phase 12).

## Verification

- Tests: the move of each old setting; each level with each kind of field at the machine and at the server; lowering deletes; another person cannot raise or read; a new machine without a terminal sends nothing.
- One test with a false home folder that fails when a file is opened before the answer.
- Pictures of the page with one and with fifteen accounts. Typecheck and lint.

## Deliverables

The code, the migration, the tests, a changeset, and `reports/09-permission-levels-and-what-is-read.md`.
