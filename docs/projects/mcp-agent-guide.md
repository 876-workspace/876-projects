# Agent sessions

Use `session_start` for implementation, `session_update` for meaningful progress, and `session_end` with outcome, summary and changed paths. Keep using native todos; `eight76 setup` installs hooks that synchronize their progress.

Create child sessions before delegation and pass each worker its returned workerBrief. Use `docs_check` and `docs_write` over changed source paths before finishing. The Agents page at `/agents` shows session trees and server-observed activity.

Git reconciliation and work authorization remain available in the full MCP profile. Transcript capture and runtime telemetry remain separate from agent-session liveness.
