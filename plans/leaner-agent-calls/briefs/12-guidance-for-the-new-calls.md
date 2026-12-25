# Guidance for the new calls

## Objective

Agents use the short way, and no standing text tells them to use a model or an account that may be gone.

## Scope

Part of the branch, written after all other phases are merged into it:

- `sdk/src/guidance/seed.ts` and `agent-instructions.ts`: agent sessions, delegation, finish, delivery lifecycle. The server takes its guidance from this file with `syncSeed`
- `.agents/skills/delegation/SKILL.md` and other files below `.agents` in this repository
- `AGENTS.md`, only where it names a longer way
- A draft of the MCP reference page in `plans/leaner-agent-calls/reports/12-mcp-reference-draft.md`

After the release, done by the orchestrator, and not in this branch:

- Publish the reference page with the `docs.write` workflow, and run the guidance sync
- The delegation skill in the repository `876`
- `/etc/876/fleet-rules.md` and the `CLAUDE.md` copies on each machine, after the owner agreed to the text
- `/usr/local/bin/876-record-check`: compare it with the server's checks, and remove it when the server refuses the same cases

## Requirements

- Name `steps`, `work.deliver`, `run.list`, `docs_page.get` and `fleet: "full"`, each with one example that matches the merged schema. Remove the longer way that each replaces. Leave out a call whose phase is not in the branch, and say so in the report.
- Say that fleet changes come by themselves, that an orchestrator plans with the newest ones, and that it does not ask again or try a model to find out.
- Search the files in scope for names of models and accounts: `git grep -niE "neon|hydrogen|carbon|argon|agy[0-9]|claude[2-4]|gpt-|sonnet|grok" -- sdk/src/guidance .agents AGENTS.md`. Where a text makes a fixed choice, write the rule instead: choose from the accounts that are ready and the models they list. A name that only explains something, such as an example of a brief's size, can stay.
- Text that comes from the shared handbook has a marker `876:shared` and is edited in 876 Projects. Do not change these files. List them in the report with the text you propose.
- The guidance that a session loads is not longer than before. Give the number of characters before and after for each entry you change.
- The draft of the reference page has, for each new call: what it does, its input as a table, one example with its answer, and its errors.

## Constraints

- Change only what this Brief names. Do not reformat other text.
- Follow `.agents/rules/projects/writing.md`.
- No rule becomes weaker: rights, reviews and what workers may do stay as they are.

## Out of scope

New rules for how agents work.

## Verification

- `pnpm check:instructions`, the tests of the guidance seed (`guidance.sync.test.ts` and those beside `seed.ts`), and the typecheck of `sdk` and the API.
- Check each example against the schema in the code with a small script. It does not have to stay.

## Deliverables

The changed texts, a changeset, the draft page, and `plans/leaner-agent-calls/reports/12-guidance-for-the-new-calls.md`.
