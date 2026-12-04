# Sub-agent sessions and account names, remaining fixes

Issues: PROJ-287 (Claude sub-agent sessions), PROJ-295 (account names and plan details).
Repository: the delegation-service checkout given as your working directory, branch feat/delegation-service-defaults. Do not commit.
Never open token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, token fields in `auth.json`.
Read first: `plans/delegation-service/reports/07-claude-sub-agent-sessions.md` and `plans/keepalive-and-organization-views/reports/03-account-names-and-plan-details.md`. They name what is left. This Brief is only those leftovers; don't redo the phases.

## Fixes
1. **Hook template.** Bring `mcp/templates/hooks/claude-code/settings.example.json` in line with the matcher that `cli/src/integration/hook-config.ts` now generates, so the template synchronization test in `cli/src/integration` passes.
2. **Agent plan panel.** In `src/features/agents/fleet/agent-trail.tsx` and its parent, when a sub-agent session reports no plan tasks, show its current activity (last tool or status line the session already carries) instead of "No plan tasks reported".
3. **Sub-agent title.** When a sub-agent session is linked to a Brief, title it with the Brief's title from 876. Otherwise keep `<agent type> sub-agent`. Never use the prompt text as a title.
4. **Codex account identity.** `cli/src/daemon/account-profile.test.ts` / `accounts.test.ts` has one failing case: a shared Codex account identity falls back to low confidence. Make the shared Codex identity resolve with the same confidence as before Phase 3 (read `git diff b091afb84 -- cli/src/daemon/accounts.ts` to see what changed), without reading token fields.
5. **Unresolved points in report 03** (consent, ownership, account identity): for each, either implement what the Brief and plan Decisions already say, or list it in your report as a question with your recommended answer. Don't invent new behaviour.

## Checks
- `cd cli && npx vitest run src/integration src/daemon/account-profile.test.ts src/daemon/accounts.test.ts --maxWorkers=1`
- `cd apps/api && npx vitest run src/modules/delivery/delivery.usage.test.ts --maxWorkers=1`
- Skip typechecks: this machine lacks the memory. Say so in the report.

## Report
`plans/delegation-service/reports/10-sub-agent-sessions-and-account-names-fixes.md`: each fix, files changed, check commands with results, questions left.
