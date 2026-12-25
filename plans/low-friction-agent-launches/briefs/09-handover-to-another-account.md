# Handover to another account

## Objective

One command moves a running delivery to another account and confirms that the new session has taken over.

## Scope

- New: `cli/src/daemon/handover-command.ts` and its server side in `apps/api/src/modules/agent-sessions/`
- `cli/src/cli.ts`, `cli/src/integration/hook-notices.ts`, `cli/src/daemon/usage-preflight.ts`
- `apps/api/src/modules/delivery/delivery.takeover-repository.ts`, `apps/api/src/modules/issue-claims/`, `sdk/src/resources/agent-sessions.ts`
- `mcp/src/operations/` for the workflow
- The tests beside these files

`eight76 handoff` already exists, for cloud agents. This is a different command, `eight76 handover`; name both in the help text of each. Read `../plan.md` and all Decisions first. Phases 7 and 8 must be in your branch.

## Requirements

### 1. The command

`eight76 handover [--to <account>] [--machine <name>] [--session <id>] [--note <file>] [--dry-run] [--json]`

It hands over the calling orchestrator session, or the one named with `--session` when the same person owns it.

| Step | What happens | When it fails |
| --- | --- | --- |
| 1. Account | `--to`, or the account of a tool that can orchestrate with the most usage left, by fresh readings. Never the current one | Stops, and lists the accounts with their usage |
| 2. Note | Writes the handover note: Goal, Plan, Issue, branch and folder, uncommitted files, open pull requests, live and queued workers, the approval, the todo list, and the text of `--note` | Stops |
| 3. Launch | Starts an orchestrator with the launch check, on the same Issue and folder, with the note as its instructions. It is independent, and records the old session as its launcher | Stops. The old session keeps everything |
| 4. Confirm | Waits up to 5 minutes for the start check of Phase 7 to pass and for its first todo list or session update | Ends the new session. The old one keeps everything |
| 5. Move | In one transaction: claims, live and queued workers, and the orchestrator place on the Run go to the new session | Rolled back, then as step 4 |
| 6. End | The old session ends as `handed_off` with a link to the new one | Reported. The move stays |

- Until step 5 the old session is in charge, and the new one is told to read and plan but to change nothing. After step 5 it gets a notice: "You are now in charge."
- Workers keep running. Their notices go to the new session from step 5 on.
- `--dry-run` shows the account, the note and what would move.
- Running it again after a failure continues, and never makes two orchestrators: a second handover of a session that has one in progress reports on that one.
- The output has one line per step, and ends with the new session's id, its link and the command to open it.

### 2. The move

One API call takes the old and the new session. It checks that both belong to the same tenant and project and were started for the same person, that the new one is a live orchestrator, and that the caller may act for the old one. A delegated worker's token cannot use it. Use the lineage function of Phase 1 for the workers. `delivery.takeover-repository.ts` already moves work between sessions: extend it instead of writing a second one.

### 3. The offer at 80 percent

When a fresh reading shows the session's account at 80 percent or more of its 5-hour or weekly limit, the orchestrator gets one notice per window: the usage, the reset time, the best account and the exact command. It is a suggestion. Nothing moves by itself. A preference `delegation.handoverNoticeAt` holds the percentage: 50 to 95, or off, default 80.

### 4. MCP

A workflow `session.handover` with the same steps, for agents without a shell on that machine. It uses the machine's daemon through the existing command channel.

## Constraints

- Never copy a token, an environment value or a conversation into the note.
- Never commit, stash or reset files. Uncommitted work is listed and stays in the folder.
- Both sessions on one machine by default. With `--machine`, refuse while the folder has uncommitted or unpushed work.

## Out of scope

Moving a conversation between tools, and moving without a person or an orchestrator asking for it.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change, with a fake tool binary for the new session.
- Typecheck of `sdk`, `cli`, `mcp` and `apps/api`.
- New tests: every row of the step table with its failure; a new session that never answers; two handovers at once; a session of another person.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/09-handover-to-another-account.md`.
