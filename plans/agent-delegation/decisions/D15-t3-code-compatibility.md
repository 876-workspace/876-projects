# D15 — Compatible with T3 Code; one runtime owner per execution

Status: accepted (2026-11-08).

## Context (verified 2026-11-08 from github.com/pingdotgg/t3code docs)

- T3's server owns provider processes, terminals, Git and files. Orchestration (`apps/server/src/orchestration-v2/`) commits intent first, then an effect worker launches providers.
- Its MCP server (`t3-code`) exposes `orchestrator_capabilities`, `delegate_task` (`task`, `target{providerInstanceId,driverKind,model}`, `title`, `role`, `mode async|wait`, `timeoutMs`, `clientRequestId`, …; returns `taskId`, `childThreadId`, `childRunId`, `childNodeId`, `status`, `workState`, `latestTerminal*`, `hasPendingQuestion`, `waitTimedOut`, …), `task_status`, `task_cancel`, `create_threads`, `t3_thread_launch|list|read|update|send|wait|interrupt`, `t3_pending_request`.
- T3 passes its own MCP to child sessions (Codex `thread/start` config, Claude Agent SDK `mcpServers`, Cursor `mcpServers`, Pi env `T3_MCP_URL`/`T3_MCP_BEARER_TOKEN`, ACP `session/new`). Outside agents connect over OAuth with a pairing code.
- Existing repo notes: `docs/architecture/harness-capture-contracts.md` § "T3 Code".

## Decision

1. 876's `delegate` uses T3's field names and result shape where they overlap.
2. Inside T3, orchestrators delegate with T3's `delegate_task`; children attach to 876 via `brief_context` when the 876 MCP is loaded; the task text carries `876 brief: <id>`.
3. Phase 10 first verifies from T3 source whether providers load user MCP/hook config, then (if feasible) adds a daemon runtime adapter `t3` that launches via `t3_thread_launch`, binds the execution (`authority: external`, `provider: t3`, `threadRef`, `runRef`), mirrors state via `t3_thread_wait`/`t3_thread_read` and cancels via `t3_thread_interrupt`.
4. 876 never launches a duplicate for an execution whose binding authority is `external`.

## Verified facts (verified 2026-11-09 from T3 Code commit d0f1f7200dce1229f75314b3d9eb1d7ac3abb607)

1. **Provider settings and MCP loading in child sessions**:
   - **Claude Agent SDK**: `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts:1836-1904` (`buildClaudeAgentSdkQueryOptions`) omits `settingSources` when calling `query(...)` (`ClaudeAdapterV2.ts:1278-1281`). Any `mcpServers` option is stripped before query invocation (`ClaudeAdapterV2.ts:1190`) and applied post-query via `queryRuntime.setMcpServers(mcpServers)` (`ClaudeAdapterV2.ts:1287-1291`) containing only T3's injected `t3-code` HTTP server (`ClaudeAdapterV2.ts:2031-2038`). Only internal subagent device instructions hooks are passed (`ClaudeAdapterV2.ts:1900-1902`). User hooks and user/project MCP servers from `.claude/settings.json` are NOT loaded into query sessions. (`resolveClaudeSettings` is called with `settingSources: customHome ? ["project", "local"] : ["user", "project", "local"]` at `ClaudeAdapterV2.ts:4919, 4951` strictly for capability/bypass probes, not for runtime queries).
   - **Codex**: `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts:7166-7175` calls `client.request("thread/start", codexThreadRuntimeParams(...))`. `codexThreadRuntimeParams` (`CodexAdapterV2.ts:1406-1448`) passes configuration overrides via dot-keys: `"mcp_servers.t3-code"` and `"mcp_servers.t3-code-direct"`. Codex App Server merges these dot-keys on top of the user's `config.toml` (which is symlinked into the shadow home per `apps/server/src/provider/Drivers/CodexHomeLayout.ts:32-72, 143-159`), preserving user-configured MCP servers in `config.toml` (line 1437: `"// Override only T3's servers so launch-argument MCP servers survive."`).
   - **Cursor**: `packages/provider-cursor/src/server/adapter.ts:288-321` (`makeCursorAgentOptions`) explicitly supplies `settingSources: ["project", "user", "team", "mdm", "plugins"]` (`adapter.ts:314`). Ambient MCP servers from `settingSources` merge with T3's create/send `mcpServers: { "t3-code": ... }` (`adapter.ts:2402: "// Create-time and send-time mcpServers merge with settingSources (SDK >= 1.0.39)."`).
   - **OpenCode**: `packages/provider-opencode/src/server/v2/adapter.ts:3113-3133` dynamically injects T3's MCP server via `client.mcp.add(...)`. Ambient MCP servers configured in `opencode.json` survive and remain accessible.
   - **ACP (Grok / Generic ACP Registry)**: `packages/provider-acp/src/server/AcpSessionRuntime.ts:2136-2150, 2252, 2454, 2467, 2484` passes `mcpServers: sessionMcpServers(initializeResult)` with only T3's servers. Downstream loading of user tools depends entirely on the ACP agent binary.

2. **Passing extra environment variables or MCP servers to launched threads**:
   - **Per thread**: Neither `t3_thread_launch` (`apps/server/src/mcp/toolkits/project/tools.ts:124-156`) nor `delegate_task` (`packages/contracts/src/orchestratorMcp.ts:169-197`) accepts parameters for extra environment variables or MCP servers.
   - **Per project**: `t3.json` (`packages/contracts/src/t3ProjectFile.ts:78-116`) only configures `$schema`, `iconPath`, `defaultThreadEnvMode`, `worktreeSubmodules`, and `scripts`. `ProjectSettingsOverrides` (`packages/contracts/src/settings.ts:1114-1146`) only overrides general thread options and `providerInstances.<id>.enabled`. Neither supports project-scoped environment variables or extra MCP servers.
   - **Global provider instance**: Environment variables can only be configured globally per provider instance via `ProviderInstanceConfig.environment` (`packages/contracts/src/providerInstance.ts:75-82`, `packages/contracts/src/settings.ts:1456`). Custom MCP servers cannot be added via T3 configuration; only T3's internal `t3-code` server is injected.

3. **Non-interactive credential acquisition, token storage, scopes, and expiry**:
   - **Flow**:
     1. `POST /oauth/mcp/register`: RFC 7591 dynamic client registration returns a signed stateless `client_id` (`apps/server/src/auth/McpOAuth.ts:319-350`, `apps/server/src/peer/PeerLinks.ts:285-303`).
     2. `POST /oauth/mcp/decision`: Non-interactive authorization using PKCE S256 and `{ _tag: "pairing-code", code: "<pairing-code>", access: "<access>" }` (`apps/server/src/auth/mcpOAuthHttp.ts:138-149`, `apps/server/src/auth/McpOAuth.ts:448-487`, `apps/server/src/peer/PeerLinks.ts:310-332`), consumed by `EnvironmentAuth.consumeMcpApprovalCode` (`apps/server/src/auth/EnvironmentAuth.ts:1360-1377`). Returns `{ redirectTo: "...?code=<code>&state=<state>&iss=..." }`.
     3. `POST /oauth/mcp/token`: Authorization code exchange (`apps/server/src/auth/McpOAuth.ts:496-557`, `apps/server/src/peer/PeerLinks.ts:350-370`). Returns `{ access_token, token_type: "Bearer", expires_in, scope }`.
   - **Token storage**: Persisted in SQLite `auth_sessions` (`apps/server/src/persistence/AuthSessions.ts:34-45`) via `SessionStore.issue` (`apps/server/src/auth/SessionStore.ts`). Client-side credentials in T3 peer links use `ServerSecretStore` + SQLite `peer_environment_links` (`apps/server/src/peer/PeerLinks.ts:83-88, 123-134`). For 876, Part 2 specifies `~/.876/t3-credentials.json` (mode 0600).
   - **Scopes**: `orchestration:read` and `orchestration:operate` (`apps/server/src/auth/McpOAuth.ts:63`, `packages/contracts/src/auth.ts:14-15`).
   - **Expiry**: Fixed 30-day TTL (`MCP_CLIENT_SESSION_TTL = Duration.days(30)`, `apps/server/src/auth/EnvironmentAuth.ts:78`).
   - **Refresh**: Non-interactive token refresh is **not supported**. The server OAuth endpoint only accepts `grant_type: "authorization_code"` (`apps/server/src/auth/McpOAuth.ts:96, 500-502`) and issues no `refresh_token`. When the 30-day token expires or is revoked, a new pairing code is required.

4. **Identifiers and status reporting**:
   - `t3_thread_launch` returns `threadId: ThreadId` (maps to `threadRef`) and `runId: Schema.NullOr(RunId)` (maps to `runRef`) (`apps/server/src/mcp/toolkits/project/tools.ts:157-164`).
   - `t3_thread_read` returns `thread.threadId` (`threadRef`), `thread.latestRunId` (`runRef`), `thread.activeRunId` (`runRef`), `recentRuns[].runId` (`runRef`), and `items[].runId` (`runRef`) (`packages/contracts/src/orchestratorMcp.ts:493-500`).
   - `t3_thread_wait` reports `status: OrchestratorMcpThreadStatus` (`packages/contracts/src/orchestratorMcp.ts:542-551`), which evaluates to `"idle" | "preparing" | "queued" | "starting" | "running" | "waiting" | "completed" | "interrupted" | "failed" | "cancelled" | "rolled_back"` (`packages/contracts/src/orchestratorMcp.ts:307-311`, `packages/contracts/src/orchestrationV2.ts:597-609`).

5. **`t3_thread_read(view: activity)` exposure**:
   - **Terminal state**: Exposed in `thread.status` (`OrchestratorMcpThreadStatus`), in `recentRuns[].status` (`OrchestrationV2RunStatus`), and in terminal timeline items such as `type: "error"` (`packages/contracts/src/orchestratorMcp.ts:464-470, 493-500`, `apps/server/src/mcp/OrchestratorMcpService.ts:3122-3144`).
   - **Last activity**: Exposed via `items: Schema.Array(OrchestratorMcpThreadTimelineItem)` (`packages/contracts/src/orchestratorMcp.ts:472-491`, `apps/server/src/mcp/OrchestratorMcpService.ts:3134-3141`). Each timeline item contains `position`, `itemId`, `runId`, `type`, `status`, `title`, `text`, `textTruncated`, and `updatedAt`. The last element in `items` represents the latest activity.
   - **Pending questions**: Exposed in `items` as timeline items with `type: "user_input_request"` (`packages/contracts/src/orchestrationV2.ts:1669-1674`, `apps/server/src/mcp/OrchestratorMcpService.ts:913-914`), with `status: "pending"` and `text` serializing the questions. In addition, `t3_pending_request` (`apps/server/src/mcp/toolkits/thread/tools.ts:127-145`) allows listing, reading, and answering pending requests by `requestId`.
