# Handoff commands and prompt report

## Summary

One command, `eight76 handoff create`, hands a plan's Briefs to a cloud agent and prints the prompt to paste. The same is possible from MCP with the `work_handoff` resource. Handoffs can also be listed, read, given a new key, revoked and closed from both.

## Changes

- **Prompt:** `buildWorkHandoffPrompt` in the SDK writes the whole text. The CLI and MCP both use it, so the two never differ.
- **CLI:** `eight76 handoff create`, `list`, `show`, `key`, `revoke` and `close`, all with `--json`. The prompt is the only thing on stdout. Notes, left-out Briefs and the host to allow go to stderr.
- **MCP:** `work_handoff` with `get`, `list`, `create` and `update`. Only an orchestrator may write. The key is in the prompt text and nowhere else in the answer.
- **Local servers:** neither the CLI nor MCP makes a key when the API address is a loopback address.
- **Guidance:** the orchestrator instructions say that work for a cloud agent goes through a handoff.
- **Older MCP failures:** the Brief's command runs the whole MCP suite, which had 17 failures. All are fixed, see Deviations.

## Changed files

- `.changeset/cloud-agent-handoff-commands.md`
- `cli/README.md`
- `cli/src/cli.ts`
- `cli/src/handoff-command.test.ts`
- `cli/src/handoff-command.ts`
- `mcp/src/agent-session-tools.test.ts`
- `mcp/src/claim-tools.ts`
- `mcp/src/custom-field-tools.ts`
- `mcp/src/delegate-tools.ts`
- `mcp/src/fleet.test.ts`
- `mcp/src/gateway/security.test.ts`
- `mcp/src/gateway/session.test.ts`
- `mcp/src/gateway/summaries.ts`
- `mcp/src/handlers.ts`
- `mcp/src/operations/catalog.ts`
- `mcp/src/operations/registry.test.ts`
- `mcp/src/schemas.ts`
- `mcp/src/tool-definitions.ts`
- `mcp/src/tool-policy.ts`
- `mcp/src/usage-tools.test.ts`
- `mcp/src/work-handoff-tools.test.ts`
- `plans/cloud-agent-handoffs/reports/03-handoff-commands-and-prompt.md`
- `plans/cloud-agent-handoffs/runbook.md`
- `sdk/src/contracts.ts`
- `sdk/src/guidance/agent-instructions.test.ts`
- `sdk/src/guidance/agent-instructions.ts`
- `sdk/src/index.ts`
- `sdk/src/project-directory.ts`
- `sdk/src/work-handoff-prompt.test.ts`
- `sdk/src/work-handoff-prompt.ts`
- `sdk/src/work-handoffs.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/work-handoff-prompt.test.ts` | 23 passed |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm --dir cli exec vitest run src/handoff-command.test.ts src/cli.test.ts` | 73 passed in 2 files |
| `pnpm --dir cli typecheck` | No errors |
| `pnpm --filter @876/projects-mcp exec vitest run` | 1265 passed in 130 files, run in four parts with `--shard`. Before this phase: 1238 passed, 17 failed |
| `pnpm --filter @876/projects-mcp typecheck` | No errors |
| SDK `src/guidance` and `src/work-handoffs.test.ts`; API `src/modules/guidance` | 124 passed in the SDK. 90 passed and 11 skipped in the API; the skipped ones need a database |
| ESLint on the new and changed sources | No errors |
| `eight76 handoff` against the live Projects API | Not run. This work does not call the live API |

The prompt test takes each command out of the built text and runs it with `sh` against a stub HTTP server. It checks the method, path, headers and body of all six commands, also for an API address with a trailing slash and one with characters the shell would change. The key in these tests is made up.

## Full prompt

Built with a made-up key, address and plan.

```text
Repository: example/repository
Integration branch: feature/faster-search
Plan folder: plans/faster-search

Do all of this work yourself in this session. Never start, delegate to or hand off to another agent.

Your Briefs:
1. Search index (example-index)
2. Search page (example-page)

How to work:
- Read AGENTS.md and the plan before you change anything.
- Do the Briefs in this order. Use one branch and open one pull request for each Brief.
- Do not merge anything.
- Use Conventional Commits. Add no attribution footers and no model names.
- Write the report file that each Brief asks for.
- Work straight through. If something blocks a part, record it in the report and go on with the rest.

Report your progress to 876 Projects with these commands. The key works only for this handoff. Never commit it, print it in a report or put it in a pull request.

export H=https://projects-api.example.test/handoff
export K=pjho_EXAMPLE-KEY-NOT-REAL

See your work:    curl -sS -H "Authorization: Bearer $K" $H
Start Brief 1:    curl -sS -X POST -H "Authorization: Bearer $K" $H/items/1/start
Say what you do:  curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d '{"message":"Running the tests"}' $H/items/1/update
If blocked:       curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d '{"message":"Why"}' $H/items/1/blocked
Finish Brief 1:   curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: text/markdown" --data-binary @<report file> "$H/items/1/finish?result=completed&pullRequest=<url>"

Send start before you change code, an update at each step of the Brief and at least every 20 minutes of work, and finish after the pull request is open. If a request fails, try it once more, then carry on working. Never stop because reporting failed.

The commands show Brief 1; use the number of the Brief you are on.
Set H and K again if a command says they are empty.

When every Brief is done, finish with a list of the pull requests and anything that is unfinished.
```

## Deviations

- The prompt has two lines after the reporting section that the Brief does not give. One is the line about setting `H` and `K` again. The other says to use the number of the current Brief, since every command shows Brief 1.
- When a plan has no folder in the repository, the prompt adds the command that reads a Brief from the API. Without it the agent would have no text to work from.
- The sentence for agents went into the orchestrator instructions and not the general ones. The general ones are at their limit of 440 words, which a test enforces, and only an orchestrator can create a handoff.
- The CLI takes `--project <KEY>` as well, for a folder without `.876/project.json`.
- The repository in the prompt comes from the `origin` of the checkout. The integration branch is in the prompt only when `--branch` names it, and a note on stderr says so. MCP takes both as `repository` and `integrationBranch`.
- A closed Brief whose phase is named in `--briefs` is refused before the API is called. A documentation Brief that is named this way is handed off.
- `--json` on `create` and `key` prints the handoff and the prompt. The key is in the prompt only.
- MCP `list` and `get` follow the other Run records: a worker may read them, limited by what the API lets it see.
- 17 older MCP failures are fixed here. Three were faults in the code: about 90 operation parameters had no description, 11 resources had no summary, and the operation list was out of order, with no reference name for `plan.get`. The rest were tests that still expected earlier behaviour of the fleet and usage texts, session fields, `delegate.start`, and what a worker may do with Docs.

## Known limitations

- The prompt names no branch for each Brief. A plan whose runbook names branches has them in the plan folder.
- `--briefs` picks phases by number. When one phase has several Briefs, all of them are taken.
- The guidance text reaches agents after the guidance seed runs on the server.

## Follow-up actions

- Rebuild the CLI and MCP on both machines, as the runbook says.
- Run the guidance seed with the deploy.
