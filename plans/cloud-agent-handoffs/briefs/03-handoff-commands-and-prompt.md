# Handoff commands and prompt

Issue: PROJ-1183 · Report: `plans/cloud-agent-handoffs/reports/03-handoff-commands-and-prompt.md`

## Objective

An orchestrator hands a plan's Briefs to a cloud agent with one command, and gets a complete prompt to paste.

## Scope

- `sdk/src/work-handoff-prompt.ts` and test
- `cli/src/handoff-command.ts`, `cli/src/cli.ts` and tests
- `mcp/src/handlers.ts`, `mcp/src/operations/catalog.ts`, `mcp/src/tool-definitions.ts`, `mcp/src/tool-policy.ts` and tests
- `sdk/src/guidance/agent-instructions.ts`, only the part on launching other agents

## Requirements

### 1. Prompt

A pure function in the SDK, used by the CLI and MCP:

```ts
export function buildWorkHandoffPrompt(input: {
  handoff: WorkHandoff
  key: string | null
  apiUrl: string
  repository: string | null
  integrationBranch: string | null
  planPath: string | null
}): string
```

Write these parts, in this order, as plain text:

1. Repository, integration branch and plan folder. Leave out what is `null`.
2. "Do all of this work yourself in this session. Never start, delegate to or hand off to another agent."
3. The Briefs, numbered by position, with title and key.
4. The work rules: read `AGENTS.md` and the plan first; one branch and one pull request per Brief; do not merge; Conventional Commits; no attribution footers or model names; write the report file; work straight through and record problems in the report.
5. With a key, the reporting section below. Without one: "Projects cannot hear from you. Put everything in the report files."
6. How to finish.

Reporting section, with the real URL and key filled in:

```text
Report your progress to 876 Projects with these commands. The key works only for this handoff. Never commit it, print it in a report or put it in a pull request.

export H=<apiUrl>/handoff
export K=<key>

See your work:    curl -sS -H "Authorization: Bearer $K" $H
Start Brief 1:    curl -sS -X POST -H "Authorization: Bearer $K" $H/items/1/start
Say what you do:  curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d '{"message":"Running the tests"}' $H/items/1/update
If blocked:       curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d '{"message":"Why"}' $H/items/1/blocked
Finish Brief 1:   curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: text/markdown" --data-binary @<report file> "$H/items/1/finish?result=completed&pullRequest=<url>"

Send start before you change code, an update at each step of the Brief and at least every 20 minutes of work, and finish after the pull request is open. If a request fails, try it once more, then carry on working. Never stop because reporting failed.
```

`export` may not last between an agent's commands, so add one line: "Set H and K again if a command says they are empty."

### 2. CLI

| Command | Does |
| --- | --- |
| `eight76 handoff create --plan <slug> [--briefs 1-6] --agent claude-duet --model <name> [--days 7] [--no-key] [--branch <name>]` | creates it and prints the prompt |
| `eight76 handoff create --brief <id> …` | the same for named Briefs; repeatable |
| `eight76 handoff list [--all]` | agent, title, progress, last update |
| `eight76 handoff show <id>` | each item, its message and pull request |
| `eight76 handoff key <id> [--days 7]` | replaces the key and prints the prompt again |
| `eight76 handoff revoke <id>` | revokes the key |
| `eight76 handoff close <id>` | closes it |

Follow `cli/src/executions-command.ts` for structure, `resolveDelegationApi`, `--json` and exit codes. `--briefs` takes phase numbers: `1-6`, `1,3`, `2`. A phase with no Brief is an error that lists what exists. Without `--briefs`, take every open Brief of the plan except documentation Briefs, and print which ones were left out.

Print the prompt alone on stdout and everything else on stderr, so it can be piped to a file. Include one line on stderr with the API host to allow in the agent's network settings.

Take the API URL from the CLI's own configuration. If it is a loopback address, refuse to create a key: "A cloud agent cannot reach this Projects server."

### 3. MCP

Resource `work_handoff`: read `get`, `list`; write `create`, `update` (action `replace_key`, `revoke_key` or `close`). Follow how `execution.record_external` is registered in the four files. Only orchestrators may write (`orchestratorWrite`). `create` and `replace_key` return the prompt as text and the handoff as data. The key appears nowhere else in the result.

Update any test that lists every operation.

### 4. Guidance

In the generated agent instructions, add to the part on launching agents: work for a cloud agent goes through a handoff, so it shows in the live view. Keep it to two sentences. Run the sync check that the repository has for this block.

## Constraints

- No key on a command line that 876 itself runs, in a log or in a file the CLI writes.
- The prompt has no issue keys from other work and no email addresses.

## Out of scope

Starting the cloud agent. A person pastes the prompt.

## Verification

- Prompt: with and without a key, each optional part missing, and a snapshot of the reporting section.
- Take each command out of the built prompt, run it with `sh` against a stub HTTP server, and check the method, path, headers and body.
- CLI: range parsing, plan with a closed Brief, loopback refusal, stdout holding only the prompt, each exit code.
- MCP: a worker is refused; list and get never contain a key.

```bash
pnpm --filter @876/projects exec vitest run src/work-handoff-prompt.test.ts
pnpm --filter @876/projects typecheck
pnpm --dir cli exec vitest run src/handoff-command.test.ts src/cli.test.ts
pnpm --dir cli typecheck
pnpm --filter @876/projects-mcp exec vitest run
pnpm --filter @876/projects-mcp typecheck
```

## Deliverables

- The code and tests
- The report, with one full prompt built with a fake key
