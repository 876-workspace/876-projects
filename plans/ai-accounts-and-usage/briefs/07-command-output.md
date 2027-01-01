# Command output

## Objective

A person reads the state of all accounts at a glance in the terminal, and an agent gets the same facts as clean JSON.

## Scope

- `cli/src/daemon/usage-command.ts`, `usage-snapshot.ts` (`formatUsageSnapshot`), `usage-debug.ts`
- `cli/src/daemon/fleet-command.ts` and `fleet-context.ts`, where they print accounts
- Help texts and their tests

## Requirements

### 1. Commands

```text
eight76 usage                         table of the accounts of all machines
eight76 usage --local                 only what this machine reads
eight76 usage --stored                the stored readings, without reading now
eight76 usage --account <name>        one account with all its limits
eight76 usage --provider <key>        accounts of one provider
eight76 usage --json                  the report document
eight76 usage --diagnostics           reader problems on this machine
```

A command that a person or agent runs takes a live reading, and no stored one decides, however recent (PROJ-1471). This holds for `eight76 usage`, `fleet status` and the check before a launch:

- Accounts are read side by side, each once at a time: a second command waits for the first reading.
- After 15 seconds for an account, the last reading is shown with its time and "No live reading was possible".
- The new reading is stored, so that every screen has it. A provider that asked to wait is not read before that time.

`usage snapshot`, `check`, `classify` and `show` keep their jobs under these names only where scripts in this repository use them. Find the uses with `git grep`. Replace the others, and remove the old forms from the help.

### 2. Table

```text
ACCOUNT    PROVIDER    5-HOUR   WEEKLY   OTHER                 STATE
claude2    Anthropic   88%      77%                            Ready, 5-hour resets 14:00
codex      OpenAI      0%       100%                           Used up until Sat 16:58
agy        Google      -        13%                            Ready
deepseek   Vercel      $0.20/$1 -        month $1.00/$5.00     Ready
claude     Anthropic   ?        ?                              Unexpected answer, worked 24 Dec 02:16
```

- `-` means that the plan has no such limit, and `?` that it is not known. A line below the table says so when one is used.
- An old value gets its age: `77% (3h old)`.
- Times are local, with the date when it is not today.
- Below 100 columns, OTHER moves to a second line. Below 60, each account is a small block. Without a terminal there are no colours and no cut text.
- State is always a word, also with colours.
- Accounts are in the order of the usage sheet.

### 3. JSON

`--json` prints one object: `{ generatedAt, accounts: [{ name, report, state }] }`, where `report` is the contract and `state` is `AccountState`. Standard output holds only that object, also when a read failed. Notes and errors go to standard error. The exit code is 0 when the data could be shown, 1 when nothing could be read, and 2 for wrong arguments.

Private accounts of other people follow the same rules as in the app.

### 4. Diagnostics

For each account with a problem: the reason, the next step, the last good read, the next try, and the path of the log. The cleaned raw answer appears only here, and only with `--diagnostics --raw`.

## Out of scope

Live updating output, and other commands.

## Verification

- Tests: a table with each kind of value at 120, 80 and 50 columns; `--json` can be parsed when one reader fails; notes go to standard error; exit codes; no raw answer without `--raw`.
- Existing tests of the usage and fleet commands. Typecheck of `cli`.

## Deliverables

The code, the tests, a changeset, and `plans/ai-accounts-and-usage/reports/07-command-output.md`.
