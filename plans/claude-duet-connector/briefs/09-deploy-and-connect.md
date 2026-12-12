# Deploy the Projects MCP connector and connect it in Claude Duet

Issue: PROJ-786
Repository: 876-workspace/876-projects and the hosted deploy configuration in 876-workspace/876, branch feature/claude-duet-connector. Do not commit.
Starts after Briefs 01 to 08 are merged and deployed.

Read `AGENTS.md` and the deployment skill first. Deploying needs the owner's go-ahead; this Brief
prepares configuration and checks. Owner steps are marked.

## Objective

A working connector people can add to Claude Duet.

## Target shape

1. Route `https://<projects host>/mcp` and both `/.well-known/oauth-protected-resource` paths to the
   new process behind the same TLS proxy as the web app.
2. Check the deployed Projects host has a public HTTPS name reachable from Anthropic's network,
   160.79.104.0/21, for both the server and the 876 sign-in pages.
3. Check from Claude Code first: `claude mcp add --transport http 876-projects https://<projects host>/mcp`.
4. Owner: add it in Claude Duet under Settings > Plugins or Connections (claude.ai: Customize >
   Connectors > Add custom connector; Team and Enterprise: an Owner adds it under Organization settings >
   Connectors, each member connects with their own account), with the Claude client ID from Brief 01
   under Advanced settings.
5. Owner, with the worker watching logs: try the six example asks in `runbook.md`.

## Verification

- [ ] Claude Code and Claude Duet both connect and sign in through 876
- [ ] The six example asks work end to end
- [ ] Disconnecting in Claude or revoking in 876 ends access

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
