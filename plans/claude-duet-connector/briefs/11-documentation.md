# Projects connector for Claude Duet documentation

Issue: none filed; covers the goal "876 Projects connector for Claude Duet"
Output: 876 Projects docs in the PROJ project, through the `docs.write` workflow. Change no repository file.
Starts after Phase 9; update the connecting page again when Phase 10 merges.

Read `.agents/skills/engineering-handbook/SKILL.md` (if present), then the merged code and the reports in
`plans/claude-duet-connector/reports/`. Write Stripe-style pages:

1. **Connecting Claude to 876 Projects:** the connector URL, adding it in Claude Duet, claude.ai and
   Claude Code, the client ID under Advanced settings (until Phase 10), signing in with 876, scopes,
   disconnecting and revoking.
2. **Connector tools:** the 16 tools, their inputs, what each does, which are read and which write, and
   suggested permission settings.
3. **How the connector acts as you:** per-user tokens, `x-actor-session-token`, the organization chosen
   at sign-in, and why there are no delete tools.
4. **Running the connector:** the `mcp/src/http.ts` process, environment variables, routing `/mcp` and
   the metadata paths, and the Anthropic network range.

Every claim matches the code; name the files. Update existing pages on the MCP server instead of adding
duplicates.
Report: `plans/claude-duet-connector/reports/11-documentation.md` with the page titles and ids.
