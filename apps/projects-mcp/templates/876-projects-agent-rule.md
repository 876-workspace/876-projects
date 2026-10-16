# Install the 876 Projects guide

Add a read-first pointer to the full [876 Projects guide](https://github.com/876-workspace/876/blob/main/.agents/rules/876-projects-mcp.md)
in each harness's native instructions. In this repository the path is
`.agents/rules/876-projects-mcp.md`.

Use `AGENTS.md` for harnesses that consume it, `CLAUDE.md` for Claude Code,
`.cursor/rules/` for Cursor, and `.github/copilot-instructions.md` for Copilot.
Use the native equivalent for Muse, OpenCode and other harnesses. Where the
harness cannot fetch a guide, install the current canonical full rule and
refresh it when the source changes. Do not maintain a separate paraphrased policy.

The pointer must say: read the guide before every task and when joining delegated
work; Projects tracking, documentation and verified Live presence are mandatory
for every agent, with establish-verify-repair sequencing: repair is required
before work can continue. Include
the guide reference and actual assignment IDs in every delegation launch message.

Preserve the user's existing planning, model and delegation settings. Harness
MCP configuration is managed by the trusted `876 mcp` runtime; see the guide
for discovery, repair, supported presence adapters and failure recovery.
