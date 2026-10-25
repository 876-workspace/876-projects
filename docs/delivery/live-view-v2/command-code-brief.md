# Brief (Command Code): harness capture contracts — research note

Checkout: `/root/projects/876-projects`, branch `feat/live-view-v2`. Another agent is editing
code on this branch right now. **Write exactly one file:**
`docs/delivery/live-view-v2/harness-contracts.md`. Edit nothing else. Never commit, stash,
reset or switch branches.

## Goal

876 Projects shows a Live snapshot of what AI agents are doing. Today that depends on agents
remembering to call MCP tools, and they often forget. We want to capture state from the
harness itself, through hooks, plugins or session files, at zero model cost. Find out what
each harness actually exposes.

For each harness: **Claude Code, Codex CLI, opencode, Cursor (agent/CLI), Gemini CLI,
Cline, Command Code** (and briefly T3 Code, for how its orchestration v2 tracks agents and threads). Report:

1. Hook/plugin/event mechanism: names, config file location, and payload fields.
2. Todo/plan tool: name and payload shape (Claude Code `TodoWrite`/task tools, Codex
   `update_plan`, opencode `todowrite`, …). Can a hook observe it?
3. Sub-agent spawn and stop events, and whether the child knows its parent (ids, env vars).
4. Where the **exact model id** and **reasoning effort** are available (hook payload,
   transcript, config, env).
5. Session identity: a stable session id across user prompts? Resume and clear behavior?
6. What `cli/src/integration/**` and `mcp/src/capture/**` in this repo already handle for
   that harness, and the gaps. Read those files.

Use official docs or source where you can reach them, and cite URLs. Mark anything unverified
as **unverified**. Never guess. Keep it to a table per harness plus a short
"recommended capture path" section. 150–300 lines.

When done, append a 5-line summary at the end of the same file and exit.
