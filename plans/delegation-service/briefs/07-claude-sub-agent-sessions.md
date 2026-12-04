# Claude sub-agent sessions, titles and plans

Issue: PROJ-287 (also covers PROJ-264)
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Other workers edit `cli/src/cli.ts`, `cli/src/daemon/`, `cli/src/harnesses/`, `cli/src/end-reason.ts`,
`sdk/src/ai-catalog/`, `sdk/src/machines.ts` and `apps/api/src/modules/delivery/` and
`apps/api/src/modules/execution-requests/` at the same time. Stay in `cli/src/integration/` and the MCP
session tool (`mcp/`), plus `apps/api/src/modules/agent-sessions/` only if requirement 2 needs it.

Read `AGENTS.md` first.

## Problem

Owner, 2026-12-03: Claude Code's own sub-agents (Agent tool) always show in the live view as "Untitled work" or
"general-purpose: <description>", with no checklist. Screenshot: one sub-agent appears twice, "Untitled work" and
"general-purpose: Wave one fixes", both running 25 minutes.

Evidence from 30 sub-agent transcripts (`~/.claude*/projects/*/*/subagents/agent-*.jsonl`, last 25 hours):

- The `SubagentStart` hook creates the session with `subagentTitle(agentType, description)`
  (`cli/src/integration/hook-run.ts`, line 678), so the title starts with the agent type.
- 24 of 30 sub-agents then call `projects_session` `start` themselves (they read the repository's
  "presence first" rule), with `parent` and `issue` and often no `title`. That creates a second session,
  shown as "Untitled work". The hook's session and the sub-agent's own session are never joined.
- None of the 30 called `TodoWrite`, `TaskCreate` or `TaskUpdate`. Several sent `projects_session` `update`
  calls, which accept `tasks`.

## Requirements

1. **One session per sub-agent.** When a sub-agent calls `projects_session start` (the PreToolUse hook sees
   it: `hook-config.ts` line 50 already matches `mcp__.*876.*__projects_session`, and the event carries
   `agentId`), the call binds to the session the hook created for that agent instead of creating another.
   Use the hook's ability to change tool input (`updatedInput` in Claude Code's PreToolUse output; confirm
   in the installed Claude Code version) to turn it into an `update` of the bound session carrying the
   sub-agent's title, stage and tasks; or make the server's `start` adopt an active session with the same
   `nativeRef`. Pick one, state why in the report, and test it.
2. **Titles.** A sub-agent's title is its description (the Agent tool's `description`), without the agent
   type. The type stays in `identity.role`. A later title from the sub-agent's own session call replaces it.
   With no description, use the first line of the prompt only if it is the Brief title; otherwise
   `<agent type> sub-agent`. Never "Untitled work".
3. **Plans.** At `SubagentStart`, return additional context to the sub-agent (Claude Code's
   `hookSpecificOutput.additionalContext` for that event; confirm it is supported, and if not, use the
   first PreToolUse of that agent): its 876 session ID, "do not start another session", and "keep your plan
   with your todo tool if you have one, otherwise send it as `tasks` in `projects_session update`".
   Sub-agent `projects_session update` calls with `tasks` sync to the bound session.
4. **Live view.** A sub-agent with no plan shows its current tool activity, not an empty checklist.

## Constraints

No changes to how eight76-launched workers are titled or tracked. Prompt text is private: never publish it
except the Brief title case above.

## Verification

- Unit tests in `cli/src/integration/` for: start rebound to the hook's session, title rules, additional
  context at start, `update` tasks syncing to the bound session.
- Run `pnpm --dir cli exec vitest run src/integration` and `pnpm --dir cli typecheck` (and `mcp` or
  `apps/api` tests and typecheck if touched). Report the commands and results.
- Do not start real sub-agents to test; use recorded hook payloads from the tests' fixtures.

## Deliverables

Code, tests and the Execution Report.
