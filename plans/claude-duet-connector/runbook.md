# Runbook

Branch: feature/claude-duet-connector in 876-workspace/876-projects (this plan) and, for Phases 1, 2, 3
(hosted part), 9 and 10, a branch of the same name in 876-workspace/876.
Check `eight76 fleet board`, `eight76 fleet status` and `fleet-reap` before each launch.

| Phase | Brief | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | 01-projects-scopes-and-claude-client | PROJ-781 | Claude or Codex, medium effort | D09 answered, plan import | blocked: D09 open |
| Phase 2 | 02-token-audience-list | PROJ-780 | Claude or Codex, medium effort | plan import | ready |
| Phase 3 | 03-http-entry-point | PROJ-776 | Claude or Codex, medium effort | Phase 2 reviewed | ready |
| Phase 4 | 04-per-request-identity | PROJ-777 | Claude or Codex, medium effort | Phase 3 reviewed | ready |
| Phase 5 | 05-assistant-tool-endpoint-adr | PROJ-779 | Claude, low effort | plan import | ready |
| Phase 6 | 06-member-list-operation | PROJ-782 | Claude or Codex, medium effort | plan import | ready |
| Phase 7 | 07-goal-status-comments-and-filter | PROJ-783, PROJ-784 | Claude or Codex, medium effort | plan import | ready |
| Phase 8 | 08-assistant-tool-set | PROJ-778 | Claude or Codex, high effort | Phases 4 to 7 reviewed | ready |
| Phase 9 | 09-deploy-and-connect | PROJ-786 | Orchestrator with owner | Phases 1 to 8 merged and deployed | ready |
| Phase 10 | 10-client-metadata-documents-and-resource-indicators | PROJ-785 | Claude or Codex, high effort | Phase 9 done (after first release) | ready |
| Phase 11 | 11-documentation | goal | Gemini writer | Phase 9 done; again after Phase 10 | ready |

The orchestrator reviews each full diff and commits per phase. Nothing has been imported or launched yet.

## Records in 876 Projects

- Project: 876 Projects (PROJ), prj_f4f272425dce430a897ec4d3ba6520fc, workspace "Efesto Technologies, Inc".
- Goal: "876 Projects connector for Claude Duet", key claude-duet-connector, goal id
  ms_01a26897d062750fb83a2d85a41320e5. Its description holds the full design (same text as
  `research/design.md`). A comment on it lists all eleven issues by release.
- Issues: PROJ-776 to PROJ-786, filed 2026-12-12. The table in `plan.md` maps each to its intended type,
  gap, build step and phase. `research/records/` holds each record exactly as drafted.

## Fix before import

1. **Issue types.** All eleven were filed as Task. Set each to the intended type in `plan.md`
   (Feature, Refactor, Documentation, Enhancement, Task) once the edit page works.
2. **Goal links.** None of the eleven is linked to the goal. Link each to
   "876 Projects connector for Claude Duet" once the web app or API allows it (see
   `research/goal-linking-gap.md`); `eight76 plans import ... --goal claude-duet-connector` may do it.
3. **Umbrella issue.** `eight76 plans import` takes one `--issue`. Either create an umbrella issue for
   the connector or import with PROJ-786 (the deploy issue, which depends on all first-release work).
4. **D09.** Answer it before Phase 1 starts.

Import: `eight76 plans import plans/claude-duet-connector --project PROJ --issue <umbrella or PROJ-786> --goal claude-duet-connector`.

## Dependencies between issues

- PROJ-777 depends on PROJ-776.
- PROJ-779, PROJ-782, PROJ-783 and PROJ-784 go with or are needed by PROJ-778.
- PROJ-785 replaces PROJ-780's audience list and removes PROJ-781's client ID step.
- PROJ-786 depends on PROJ-776 to PROJ-784.

## Deploy and connect

1. Route `https://<projects host>/mcp` and both `/.well-known/oauth-protected-resource` paths to the
   `mcp/src/http.ts` process behind the web app's TLS proxy.
2. Allow Anthropic's network, 160.79.104.0/21, to reach `/mcp` and the 876 sign-in pages.
3. Check from Claude Code: `claude mcp add --transport http 876-projects https://<projects host>/mcp`.
4. Claude Duet: Settings > Plugins or Connections > add custom connector with the URL; under Advanced
   settings enter the Claude client ID from Phase 1. claude.ai: Customize > Connectors > Add custom
   connector. Team and Enterprise: an Owner adds it under Organization settings > Connectors; each member
   connects with their own account.
5. Set the read tools to Always allow and the write tools to Needs approval.

## Example asks to try after connecting

1. "File a Billing issue: invoice PDFs show the wrong tax for Jamaica, high priority." (list_projects, create_issue)
2. "What's on my plate in Console this week?" (get_me, list_issues)
3. "Make a goal in Accounts: passkey sign-in live by 31 January, and put ACCOUNTS-7 to 12 under it." (create_goal, link_issues_to_goal)
4. "Move BILLING-41 to in review and tell the team the fix is on staging." (list_issue_statuses, update_issue, add_comment)
5. "Close the Enterprise SSO goal; everything's shipped." (get_goal, update_goal)
6. "Reassign BILLING-41 to Dana." (list_members, update_issue)

## Handoff, 2026-12-12

- Design doc: Claude Doc "876 Projects connector for Claude Duet", 12 Dec 2026, in the owner's Claude
  account. `research/design.md` holds the same content as the goal description.
- Goal and issues filed through the web app; goal links and issue types could not be set (above).
- The goal-linking bug is written up in `research/goal-linking-gap.md` but not filed; the owner decides.
- Nothing imported, launched or committed beyond this plan.
