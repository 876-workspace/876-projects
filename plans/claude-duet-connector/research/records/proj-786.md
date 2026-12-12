TITLE: Deploy the Projects MCP connector and connect it in Claude Duet
TYPE: Task
SUMMARY: Put the connector on the Projects host at /mcp behind public HTTPS, check it from Claude Code, then add it in Claude Duet and try the example asks.

## Objective

A working connector people can add to Claude Duet.

## Requirements

- Route `https://<projects host>/mcp` to the new process behind the same TLS proxy as the web app.
- Check the deployed Projects host has a public HTTPS name reachable from Anthropic's network, 160.79.104.0/21, for both the server and the 876 sign-in pages.
- Check from Claude Code first: `claude mcp add --transport http 876-projects https://<projects host>/mcp`.
- Add it in Claude Duet under Settings > Plugins or Connections (claude.ai: Customize > Connectors > Add custom connector; Team and Enterprise: an Owner adds it under Organization settings > Connectors, each member connects with their own account), with the Claude client ID under Advanced settings.
- Try the six example asks:
  1. "File a Billing issue: invoice PDFs show the wrong tax for Jamaica, high priority." (list_projects, create_issue)
  2. "What's on my plate in Console this week?" (get_me, list_issues)
  3. "Make a goal in Accounts: passkey sign-in live by 31 January, and put ACCOUNTS-7 to 12 under it." (create_goal, link_issues_to_goal)
  4. "Move BILLING-41 to in review and tell the team the fix is on staging." (list_issue_statuses, update_issue, add_comment)
  5. "Close the Enterprise SSO goal; everything's shipped." (get_goal, update_goal)
  6. "Reassign BILLING-41 to Dana." (list_members, update_issue)

## Context

Build plan step 4. Depends on every first-release issue under this goal.

## Acceptance criteria

- [ ] Claude Code and Claude Duet both connect and sign in through 876
- [ ] The six example asks work end to end
- [ ] Disconnecting in Claude or revoking in 876 ends access
