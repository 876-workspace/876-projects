# Guidance for the new calls

## Objective

Agents use the short way, and no standing text tells them to use a model or an account that may be gone.

## Scope

Done by the orchestrator after the release:

- Guidance in 876 Projects: agent sessions, delegation, finish, delivery lifecycle
- `.agents/skills/delegation` in this repository and in `876`
- The MCP reference page
- `/etc/876/fleet-rules.md` on each machine and the copies in the `CLAUDE.md` files, with the owner's agreement
- `/usr/local/bin/876-record-check`

## Requirements

- Name `steps`, `work.deliver`, `run.list`, `docs_page.get` and `fleet: "full"`, each with one example. Remove the longer way.
- Say that fleet changes come by themselves, and that an orchestrator uses the newest ones.
- Search all standing texts for names of models and accounts: `grep -rniE "neon|hydrogen|carbon|argon|agy[0-9]|claude[2-4]|gpt-|sonnet|grok"`. Replace fixed choices with the rule: "Choose from the accounts that are ready and the models they list. Order: …", where the order names kinds of work and not products. Keep what the owner decided on purpose, such as "never Opus unless named", and list these.
- The local record check repeats rules that the server has. Compare the two. Remove the local one when the server refuses the same cases; keep it otherwise and list the difference.
- The guidance that a session loads is not longer than before. Measure it.

## Constraints

Publish with the `docs.write` workflow. The owner's rule files change only after the owner agreed to the exact text.

## Verification

- Run each example once against the released version.
- Run the script of the research file on the released build, and put both tables in the report.
- Start one orchestrator session, change the plan label of a test account, and see that the change arrives without a question.

## Deliverables

The published pages and `plans/leaner-agent-calls/reports/12-guidance-for-the-new-calls.md`.
