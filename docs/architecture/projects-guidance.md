# Agent guidance

`packages/projects/src/guidance/agent-instructions.ts` owns the agent and worker instructions. MCP profiles serve the same text through server instructions and the `876://rules/orchestrator` and `876://rules/worker` resources. The default agent profile exposes session tracking, documentation units, issue basics and Goals; full exposes every remaining tool.

The guidance catalog seeds current session and Progressive Docs guidance. Work authorization is a separate durable record of the user's grants and prohibitions. Agent-session liveness derives from server activity, and runtime/OTLP telemetry remains a separate diagnostic plane.

`eight76 setup` configures MCP entries and harness hooks. Native todos update agent-session tasks. Login stores credentials and an optional default project used by hook auto-start.
