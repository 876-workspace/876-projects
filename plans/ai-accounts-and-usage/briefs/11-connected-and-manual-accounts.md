# Connected and manual accounts

## Objective

A person adds any subscription in a minute: with the sign-in a tool already has, with a key, or by typing what they pay. An agent can prepare it, and never sees a key.

## Scope

- `cli/src/daemon/accounts-command.ts`, `accounts.ts`, and a new `cli/src/daemon/accounts-connect.ts`
- The reader registry from Phase 5 and the provider registry from Phase 8
- Accounts service and routes; `Subscription`; an operation in `mcp/src/operations/catalog.ts`
- The empty state and an "Add" button in the usage sheet and Fleet usage

Read D01, D03, D05, D18, D19 and D21.

## Requirements

### 1. Commands

```text
eight76 accounts connect                     what can be connected, and what already is
eight76 accounts connect <provider> [--name <name>] [--region <region>] [--key-stdin]
eight76 accounts add <provider or name> [--plan <plan>] [--price 20] [--currency USD]
                 [--period month] [--renews 2027-02-01] [--ends 2027-01-15] [--credit 25]
eight76 accounts disconnect <name>
```

`<provider>` is any name or alias in the registry. An unknown one offers `accounts add`.

### 2. With a key

1. Say which key is needed, its page, and what else the key can do (`keyWarning`). Show what the terms say about several accounts when `manyAccounts` is `forbidden`.
2. Ask for the key without showing it. With `--key-stdin` read one line. Refuse a key as an argument, because it would stay in the shell history.
3. Write `~/.876/secrets/<account>.env` with mode 0600 in a folder with mode 0700: a new file, its mode, then a rename. Refuse a folder that others can write to.
4. Run the reader once and show the limits and what will be stored. When the key is refused, delete the file and say why. When the provider is down, keep it and say so.
5. After "Save? [Y/n]" add the account and its folder through the existing functions and sync them.

- Connecting the same account again replaces the key. Its reference comes from the provider's account or team id where the answer has one, else from a random id that stays on the machine. Never from the key.
- `connect vercel` replaces `accounts map --usage-source --env-file`. Accounts that were mapped by hand keep working. Two keys of one team are one account with two keys.
- `disconnect` stops the reader, deletes the key file and asks whether the history goes too. Without a terminal it stays.
- An account can have no tool: `tool` is null in the report.

### 3. By hand

- `accounts add`, and a form in the app, make an account with a plan, a price, a renewal or an end, and optional credit with its own end. The plan comes from the catalog when it is there.
- A provider that is not in the registry is stored with its name and initials. Names are compared without case and spaces, so that the same one is not made twice.
- Limits that a person enters have `from: entered` and the day. They are never counted in the ring. They can be changed in the form.
- One credit can have a smaller limit inside it, such as 75 USD in 24 hours within 500 USD until a date. The form offers "Limit inside this credit". Use `within` from Phase 3.

### 4. Through an agent

- Operation `account.prepare` in the existing tools, with provider, name, plan, price and renewal. It makes a manual account at once, or answers for a key: "Run `eight76 accounts connect opencode-go` on the machine that should read it." It has no field for a key, and refuses text that looks like one by `hasSecretShape`.
- "I now have OpenCode Go, add it to my fleet" is then: the agent calls it, the person pastes the key into the command.

### 5. In the app

- "Add an AI account" opens a list of providers with logo, search and what each can show. Choosing one shows the command to copy, or the form for an entry by hand. There is no field for a key in the browser.
- An account that waits for its first reading says "Waiting for <machine>", and what to check after 15 minutes.

### 6. Plans that end or change

- `--ends` and `--renews` use `renewsAt` and `renew`; look at what exists before you add a field.
- After an end the plan says "Ended, checking" until the provider reports one. Nothing is assumed from the date alone. When the provider reports another plan, the account follows it, and the end is removed.
- An account that was signed out or without a plan for 30 days is offered for removal. Nothing is removed by itself.

## Constraints

- No key in a log, an error, a process argument, an environment that a worker inherits, or the server.
- `checkSecretLookingEnv` and `validateAccountsConfigNoSecrets` stay.

## Out of scope

New readers.

## Verification

- With a temporary home folder and a false provider: connect, wrong key, provider down, again, disconnect; file modes; a key as an argument; the key is in no output and no request.
- By hand: known and unknown provider, the same name twice, credit inside credit, an end that passes.
- The operation: a key in any field is refused, also in the name.
- Pictures of the list, the form and the waiting state. Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `reports/11-connected-and-manual-accounts.md`.
