# Session binding after a conversation is cleared

Project: PROJ
Issue: PROJ-278
Goal: Fleet machines, accounts and quotas

## Summary

After `/clear`, Claude Code keeps the same MCP server process. That process keeps the conversation id it was started with, while hooks and shells use the new one. `projects_session start` then finds no session for the old id and opens a second one, reporting the model stored for the old conversation.

## Current behaviour

- `mcp/src/work-session.ts` takes the native id from the request thread or the process environment.
- The SessionStart hook in `cli/src/integration/hook-run.ts` rewrites `~/.876/pids/<harness pid>.json` with the new conversation id on `clear`.
- Observed on 2026-12-03: the pid entry held the new id while the MCP server bound sessions with the old one, twice in one Claude Code process.

## Decisions

- The harness process's pid entry is the live conversation id for Claude Code, because the hook is the only part told about a clear.
- Launched workers, bound credentials and per-request thread identities keep their given identity.
- The earlier conversation's session is not ended by the MCP server.

## Phases

### Phase 1
Live conversation id in the MCP server, with tests. Brief 01.

## Verification

Scoped MCP tests and typecheck, compared with `main` for failures that already exist. No deploy.