# Automatic detection of AI tools

## Objective

A supported AI tool that is installed and signed in on a machine appears in the fleet by itself, with what is known about its account. A tool from the catalog needs no new code for this.

## Scope

- `cli/src/daemon/accounts.ts`: `detectAccounts` (line 783), `isConfigDirSignedIn`, `applyDetectedAccounts` (line 1141), `readProviderAccountMetadata` (line 394)
- `cli/src/daemon/usage-installs.ts`: `READABLE` and `signInFiles`
- `sdk/src/ai-catalog/seed/harnesses/`: `coding-agents.ts`, `first-party.ts`, `launch-profile.ts`
- The reader registry from Phase 5
- `src/features/fleet/usage-page.tsx` and the account card: one state and one text

Phases 9, 10 and 11 come first. Read D01, D03, D04, D05 and D20.

Detection is level 3. Below that, nothing looks for tools.

## Current code

`detectAccounts` has a block for each of five tools: folders `.claude*`, `.codex*`, `.grok*`, `.gemini` with `*-home`, and OpenCode's data folder. The catalog knows many more tools, with their commands and launch profiles, among them Command Code, Kimi Code and GitHub Copilot. Nobody sees those until they are mapped by hand.

## Requirements

### 1. Detection is data

Each harness in the catalog can have:

```ts
export type HarnessDetection = {
  /** Command names, first the preferred. */
  binaries: string[]
  /** Folders below the home folder. A * stands for a variant, such as ".claude*". */
  configDirs: { path: string; variantOf?: string }[]
  /** Variable that moves the folder, such as CLAUDE_CONFIG_DIR. */
  configDirEnv?: string
  /** Files below that folder that exist only after a sign-in. Never opened. */
  signInFiles: string[]
  /** Who sells the access, when the tool has only one. */
  provider: string | null
}
```

- Move the five blocks into this form, with the same ids, labels, order and folders as today. Existing accounts keep their keys and references. Write a test with a home folder that has all of today's forms, and compare the result before and after.
- Special rules that data cannot express, such as `HOME` for Antigravity, stay as small named functions.
- Add the tools that the catalog has and whose folder and sign-in file you can confirm in their documentation or source: Command Code (`~/.commandcode`, `auth.json`; commands `cmd`, `cmdc`, `commandcode`, `command-code`), Kimi Code (`~/.kimi-code`, `credentials/`), GitHub Copilot, Cline, Hermes, and others. Name the source of each in the report. Leave out what you cannot confirm.
- `cmd` is also a system command on Windows, and other programs use short names. A command alone never proves a tool: the folder must exist too.

### 2. What is added

| Found | Fleet |
| --- | --- |
| Folder and sign-in file | An account "Command Code", private to the person who runs the daemon, state by its reader |
| Folder without a sign-in file | Nothing |
| The same account on two machines | One account, when the tool gives an id without opening a sign-in file. Otherwise one per machine, which the person can join with `accounts link` |
| A second variant of a folder | A second account |
| Sign-in file gone | The account is signed out at the next check |
| Tool and folder gone for 30 days | Offered for removal, as in Phase 11 |

- Detection runs at the start of the daemon, once an hour, and when a watched folder changes, if the daemon already watches folders. It adds no request to the server when nothing changed.
- An account that the person removed or hid does not come back by itself. Remember it in the local state until they connect it again.
- A new account is told once: "Command Code was found on <machine> and added to your fleet." It starts in the group "Other accounts" of the usage sheet, and in the ring only once it has a reading.
- The permission level of the machine turns detection on and off (Phase 9). Add no other switch.

### 3. How its usage is read

| Case | State shown |
| --- | --- |
| A reader works with the tool's own command | Read by itself |
| The reader needs a key | "Found. Connect it to see its usage: eight76 accounts connect command-code" |
| No reader | "Found. Its usage cannot be read yet." |
| It reports token use only | Its token use appears in usage and cost; the ring does not count it |

Some tools keep an API key in their own file, as Command Code does. By default it is not read. The machine setting `fleet.readKeyFiles` exists and is off by default: when the person turned it on, a reader may take the **API key** from the file of the same tool, for the address of the same provider, and nothing else. It never takes a browser session or a refresh token, never writes the file, and never stores or sends the key. `accounts connect` offers this as the short way: "Use the key that Command Code already has on this machine? [y/N]".

### 4. Token use

When a tool was detected and writes sessions that can be read, name it in the report with the format, so that a later reader can be added. Command Code writes `~/.commandcode/projects/<project>/<session>.jsonl` with `usage` per message. Do not add readers for token use here.

## Constraints

- Detection never opens a sign-in file, runs a tool in a way that costs money or starts a browser.
- No path of the home folder is sent. An email address follows the level and Phase 10.
- A tool that cannot be read never makes the ring or the fleet look broken.

## Out of scope

Installing tools, and starting workers with newly found ones.

## Verification

- The comparison of today's five tools.
- Command Code: signed in, not signed in, folder missing, the command `cmd` of another program.
- An account that was removed stays away. Two variants. Signed out and in again.
- `fleet.readKeyFiles` off and on: with off, the test fails when the file is opened.
- A catalog entry that exists only in the test is detected without other code.
- Typecheck of `cli`, `sdk` and the web app.

## Deliverables

The code, the tests, a changeset, and `plans/ai-accounts-and-usage/reports/12-automatic-detection-of-ai-tools.md`, with a table of every tool in the catalog: detected or not, and how its usage can be read.
