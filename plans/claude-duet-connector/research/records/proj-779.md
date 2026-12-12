TITLE: Decision record for a separate assistant tool endpoint
TYPE: Documentation
SUMMARY: A short ADR beside 0006 and 0007 that allows the connector endpoint to expose typed assistant tools instead of the six gateway tools.

## Topic

ADR 0006 fixes six gateway MCP tools and ADR 0007 says every caller sees one stable tool list. The connector needs a separate endpoint with 16 typed tools. Write a short ADR in `.agents/adr/` in 876-projects that records this. (read for the existing ADRs)

## Sources

Reasons to record: each typed tool gets its own permission setting in Claude, so people can allow "create issue" without allowing deletes; Claude skips the projects_describe round trip; descriptions can speak to an assistant rather than a coding agent. Linear's connector works this way with 22 tools. The stdio endpoint for coding agents keeps the six gateway tools.

## Context

Gap 3; build plan step 3. Part of goal "876 Projects connector for Claude Duet".

## Acceptance criteria

- [ ] ADR states the decision, the reasons above and that the coding-agent endpoint is unchanged
- [ ] ADR passes the three tests: hard to reverse, surprising without context, real trade-off
