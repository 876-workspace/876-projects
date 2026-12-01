# Brief 11: install the path-check hook, the live-claims context section and the small follow-ups

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed phases. `fix/session-identity-and-cli-hangs` is merged, so the files reserved in earlier briefs are now yours to edit.

## Build
1. **Path-check hook install.** Carry out items 1, 2, 3 and 5 of "Hook-install wiring left for after the other branch merges" in `plans/fleet-board/reports/04-live-defect-dedupe-report.md` exactly as written (Claude Edit/MultiEdit/Write/NotebookEdit, Codex apply_patch, agy write tools; command `eight76 hook path-check`; 2 s timeout, not async; install and uninstall tests).
2. **Live claims in `projects_context`.** Item 4 of the same list: a short live-claims section in `mcp/src/gateway/context.ts`, unless Brief 07's fleet digest already shows the caller's relevant claims (`sdk/src/fleet-digest.ts`); if it does, do nothing and say so in the report.
3. **Prompt-hook timeout.** `fleetDigestText` in `cli/src/integration/hook-run.ts` reads the server with no timeout of its own. Give that read an 800 ms abort (pass a signal through `readFleetDigest` if it accepts one, otherwise race a timer), failing open to ''. Test: a slow `fleetDigest` returns '' within the limit.
4. **Claim owner names.** From report 04's "Left for the orchestrator": pass the actor user and a display name through `claimIssue` for claims made by session start and by delegation, so teammates see a name instead of "a teammate". Test it.

## Checks
Scoped vitest with `--maxWorkers=1`, one at a time: `cli/src/integration/integration.test.ts`, the hook-fleet test, `mcp/src/gateway/context.test.ts`, and the agent-session and delegation tests you touch. No typecheck if `free -m` shows under 4.5 GB available; say so.

## Constraints
No commits, pushes, deploys, migrations or MCP writes. Never loosen a test. No new MCP tools, no polling.

## Report
`plans/fleet-board/reports/11-wiring-and-follow-ups-report.md`: changes (file:line) and every check with its command and result.
