# Harness capture contracts — what each agent actually exposes

Research date: 2026-10-25. Branch `feat/live-view-v2`. Scope: zero-model-cost capture of
session identity, plan/todo state, sub-agent topology, exact model id, and reasoning effort.
Everything below was checked against official docs or upstream source on that date; items
that could not be confirmed are marked **unverified**. Repo behavior was read from
`cli/src/integration/**` and `mcp/src/capture/**`.

Legend: **Verified** = stated or shown in an official doc/source. **Unverified** = plausible
but not documented; do not build a required path on it.

## Claude Code

Docs: [hooks](https://code.claude.com/docs/en/hooks) · [tools](https://code.claude.com/docs/en/tools-reference#task-tool-availability) · [todo tracking](https://code.claude.com/docs/en/agent-sdk/todo-tracking) · [sessions](https://code.claude.com/docs/en/sessions)

| Contract | Findings |
| --- | --- |
| Hook mechanism | JSON settings hooks at `~/.claude/settings.json`, `.claude/settings.json`, `.claude/settings.local.json`, managed policy, plugin `hooks/hooks.json`, skill/subagent frontmatter. Events: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `SubagentStart`, `SubagentStop`, `TaskCreated`, `TaskCompleted`, `PreModelSwitch`, `PostModelSwitch`, `PreCompact`, `PostCompact`, `Stop`, `SessionEnd`, plus notification/file/config events. Handlers: `command`, `http`, `mcp_tool`, `prompt`, `agent`. Common payload: `session_id`, `prompt_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`; tool events add `tool_name`, `tool_input`, `tool_response`, `tool_use_id`, `duration_ms`; `agent_id`/`agent_type` identify subagent context. |
| Todo / plan tool | `TodoWrite` input `{todos:[{content,status:"pending"\|"in_progress"\|"completed",activeForm}]}`. Since v2.1.268 the four Task tools are the default where available: `TaskCreate {subject,description,activeForm?,metadata?}`, `TaskUpdate {taskId,status?,subject?,description?,activeForm?,addBlocks?,addBlockedBy?,owner?,metadata?}`, `TaskGet {taskId}`, `TaskList {}`; `TodoWrite` returns when `CLAUDE_CODE_ENABLE_TASKS=0`. Availability is model-dependent (Opus 4.7/Sonnet 4.6/Haiku 4.5 and older by default; opt in with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`). **Observable:** `PostToolUse` matcher on those tool names; `TaskCreated`/`TaskCompleted` carry `task_id`, `task_subject`, optional `task_description`. There is no single “plan snapshot” hook — a list must be reconstructed from tool calls/results (`TaskCreate` result is `{task:{id,subject}}`). |
| Sub-agents | `SubagentStart`/`SubagentStop`, matcher on `agent_type`. Payload adds `agent_id`, `agent_type`; stop adds `agent_transcript_path` (`.../<session>/subagents/agent-<id>.jsonl`), `last_assistant_message`, `stop_hook_active`. The child shares the parent’s `session_id`; there is no separate child session id and no documented parent env var. Parent link = same `session_id` + `agent_id`. |
| Model / effort | `SessionStart` may carry `model` (can be omitted). `PostModelSwitch` carries `from_model`/`to_model` (canonical name). Common `effort` object `{level:"low"\|"medium"\|"high"\|"xhigh"\|"max"}` appears on tool-context events (`PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop`); also `$CLAUDE_EFFORT`. There is no `$CLAUDE_MODEL`. Exact assistant model id exists per message in the transcript, but that field layout is **unverified** as a stable contract. |
| Session identity | `session_id` is stable for the session and present on every hook; `prompt_id` changes per prompt. `SessionStart.source` = `startup\|resume\|clear\|compact\|fork`; `SessionEnd.reason` = `clear\|resume\|logout\|prompt_input_exit\|other`. Resume keeps the same session/transcript; `/clear` starts a fresh session id; `--fork-session`/`/branch` gets its own id. Transcripts: `~/.claude/projects/<project>/<session-id>.jsonl`. |
| Repo today / gaps | `hook-config.ts` wires SessionStart, UserPromptSubmit, PostModelSwitch, Stop, PreCompact, PostToolUse (`TodoWrite\|mcp__…session_start`), SubagentStart/Stop, SessionEnd. `hook-normalize.ts` reads model/effort/subagent ids and maps `TodoWrite`. **Gaps:** no `TaskCreate`/`TaskUpdate`/`TaskList` matcher, no `TaskCreated`/`TaskCompleted` subscription, no reconstruction of the Task list, no transcript model fallback, and `effort` is only captured when the subscribed event carries it. |

## Codex CLI

Docs: [hooks](https://developers.openai.com/codex/hooks) · [subagents](https://developers.openai.com/codex/agent-configuration/subagents) · [config](https://developers.openai.com/codex/config-reference) · [plan tool source](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/plan_tool.rs)

| Contract | Findings |
| --- | --- |
| Hook mechanism | `hooks.json` or inline `[hooks]` in `config.toml`, next to active config layers: `~/.codex/…`, `<repo>/.codex/…`; plugins may bundle `hooks/hooks.json`. All matching sources run. Events: `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `Stop`, `Interrupt`. Common payload: `session_id` (thread id), `transcript_path`, `cwd`, `hook_event_name`, `model` (active model slug), `permission_mode`; turn events add `turn_id`; event-specific `source`, `reason`, `agent_id`, `agent_type`, `agent_transcript_path`. Non-managed hooks require `/hooks` trust review (or `--dangerously-bypass-hook-trust` per run). |
| Todo / plan tool | `update_plan` input `{explanation?:string, plan:[{step:string,status:"pending"\|"in_progress"\|"completed"}]}` (source `codex-rs/protocol/src/plan_tool.rs`). Tool availability varies by version/profile — **unverified** whether a given build enables it by default. **Observable:** `PreToolUse`/`PostToolUse` match `update_plan`; the docs explicitly list it as a local function tool on the hook path. |
| Sub-agents | `SubagentStart`/`SubagentStop`, matcher `agent_type`. Payload: `agent_id`, `agent_type`, `turn_id`; stop adds `agent_transcript_path`, `last_assistant_message`, `stop_hook_active`. **The child hook payload uses the parent `session_id`** (documented), so the child has no independent session id; parent link = `session_id` + `agent_id`, plus `agent_transcript_path`. |
| Model / effort | Every hook payload carries `model` (active model slug). Reasoning effort is **not** in the hook payload. It is in config (`model_reasoning_effort`, `plan_mode_reasoning_effort`, `agents.default_subagent_reasoning_effort`) and in the per-turn `TurnContext` (`codex-rs/core/src/session/turn_context.rs`); rollout/transcript exposure is **unverified** at field level. |
| Session identity | `session_id` is the thread id, stable across turns; resume continues the same thread (`codex resume`), `/new` starts another. `SessionStart.source` = `startup\|resume\|clear\|compact\|fork`; `SessionEnd.reason` currently always `other`; `SessionEnd` also fires after 30 minutes idle with no connected client and never for subagents. Transcript path is a rollout `.jsonl`; Codex calls the format unstable for hooks. |
| Repo today / gaps | `hook-config.ts` wires UserPromptSubmit, SessionStart, Pre/PostCompact, PostToolUse (`update_plan`), SubagentStart/Stop, SessionEnd; normalizer reads `session_id`/`model` and `update_plan`. **Gaps:** no reasoning-effort read from `TurnContext`/transcript, setup does not enroll hook trust, `SessionEnd` is given only 3s, and `features.hooks`/version gating is not checked. |

## opencode

Docs: [plugins](https://opencode.ai/docs/plugins/) · [SDK/plugin types](https://www.npmjs.com/package/@opencode-ai/plugin) · [CLI](https://opencode.ai/docs/cli/)

| Contract | Findings |
| --- | --- |
| Hook mechanism | JS/TS plugins in `.opencode/plugins/` or `~/.config/opencode/plugins/`, or npm packages via `plugin` in `opencode.json`. Plugin module returns hooks: `event` (bus: `session.created/updated/deleted/idle/compacted/error/status`, `todo.updated`, `message.*`, `permission.*`, `file.*`, `command.executed`), `chat.message`, `chat.params`, `tool.execute.before`, `tool.execute.after`, `experimental.session.compacting`. Event payloads are `{type, properties}`; session events carry `properties.info` (`Session`), todo events `{sessionID,todos}`; tool hooks carry `{tool,sessionID,callID}` and output `{args}` / `{title,output,metadata}`. |
| Todo / plan tool | `todowrite`, full-list input. Bus event `todo.updated` gives `{sessionID,todos:[{content,status,priority,id}]}` where status includes `pending\|in_progress\|completed\|cancelled`. **Observable** directly via `event` and via `tool.execute.before/after`. |
| Sub-agents | `session.created` `info.parentID` identifies a child session; the child has its own `session.id`. There is no `subagentStart` event — the Task tool creates a child session. Parent link = `parentID` on the child session. |
| Model / effort | `chat.message` input carries `sessionID`, `agent?`, `model?:{providerID,modelID}`, `messageID?`, `variant?`; `chat.params` carries the full `model`; each `AssistantMessage` stores `modelID` and `providerID`. **Variant is the closest thing to reasoning effort; mapping variant→effort is unverified.** |
| Session identity | `Session.id` is stable across prompts. `session.idle` is an idle signal (the plugin docs use it for completion) but is not a documented session-end; `session.deleted` is the real end. New chats get a new id; resume reuses the id (CLI `opencode session list` / TUI session switch). `session.compacted` marks compaction. |
| Repo today / gaps | `hook-config.ts` emits a generated plugin that forwards `session.created/deleted/idle/compacted`, `todo.updated`, `chat.message`, and `tool.execute.before/after`; `hook-normalize.ts` maps `todowrite`. **Gaps:** `session.idle` is treated as end-of-session for child sessions (a child that pauses between turns can be closed early), root end depends on `session.deleted`, `session.error` is not forwarded, and a model/effort change is reported by re-sending a `SessionStart`. |

## Cursor (agent / CLI)

Docs: [hooks](https://cursor.com/docs/hooks) · [third-party hooks](https://cursor.com/docs/reference/third-party-hooks)

| Contract | Findings |
| --- | --- |
| Hook mechanism | `hooks.json` at `~/.cursor/hooks.json`, `<project>/.cursor/hooks.json`, enterprise/team sources. Events: `sessionStart`, `sessionEnd`, `preToolUse`, `postToolUse`, `postToolUseFailure`, `subagentStart`, `subagentStop`, `beforeShellExecution`, `afterShellExecution`, `beforeMCPExecution`, `afterMCPExecution`, `beforeReadFile`, `afterFileEdit`, `beforeSubmitPrompt`, `preCompact`, `stop`, `afterAgentResponse`, `afterAgentThought`, `workspaceOpen`. Common payload: `conversation_id`, `generation_id`, `model`, `model_id?`, `model_params?`, `hook_event_name`, `cursor_version`, `workspace_roots`, `user_email`, `transcript_path`. Command hooks read JSON on stdin and return JSON on stdout; exit 2 blocks. |
| Todo / plan tool | Cursor’s own stable todo/plan tool name is **unverified**; the repo assumes Claude-compatible `TodoWrite`. `postToolUse` can match any `tool_name` (including `MCP:<tool>`), so a plan/todo tool is observable if the build emits one. Plan mode output is a plan document, not a documented hook payload. |
| Sub-agents | `subagentStart` payload: `subagent_id`, `subagent_type`, `task`, `parent_conversation_id`, `tool_call_id`, `subagent_model`, `is_parallel_worker`, `git_branch?`. `subagentStop` payload: `subagent_type`, `status`, `task`, `description`, `summary`, `duration_ms`, `message_count`, `tool_call_count`, `loop_count`, `modified_files`, `agent_transcript_path` — **no `subagent_id`**. The common `conversation_id` on stop is the parent conversation, so the parent is known but the child instance is not; correlate by `agent_transcript_path`, else FIFO per `subagent_type`. |
| Model / effort | Best-in-class: every hook carries legacy `model`, optional structured `model_id`, and `model_params:[{id,value}]` (e.g. `{"id":"effort","value":"max"}`, plus `thinking`, `context`). `subagentStart` adds `subagent_model`. Exact model id and effort are both available without a transcript read. |
| Session identity | `conversation_id` is stable across turns; `generation_id` changes with every user message. `sessionStart.session_id` equals `conversation_id`; `sessionEnd` adds `reason` (`completed\|aborted\|error\|window_close\|user_close`), `duration_ms`, `final_status`. Reopening/resuming a conversation keeping the same id is **unverified**; there is no clear/resume hook. |
| Repo today / gaps | `hook-config.ts` wires `sessionStart`, `preCompact`, `postToolUse` (`TodoWrite\|MCP:.*session_start`), `subagentStart/Stop`, `sessionEnd`. **Gaps:** the normalizer requires `agent_id`/`subagent_id`, so **every `subagentStop` is dropped**; `model_params` effort is ignored; `beforeSubmitPrompt` and `stop` are unused; `parent_conversation_id` is not persisted; the `TodoWrite` assumption is unverified. |

## Gemini CLI

Docs: [hooks](https://geminicli.com/docs/hooks/) · [hook reference](https://github.com/google-gemini/gemini-cli/blob/main/docs/hooks/reference.md) · [todos](https://geminicli.com/docs/tools/todos/) · [subagents](https://geminicli.com/docs/core/subagents/) · [sessions](https://geminicli.com/docs/cli/session-management/)

| Contract | Findings |
| --- | --- |
| Hook mechanism | `hooks` in `settings.json`: project `.gemini/settings.json` > user `~/.gemini/settings.json` > system `/etc/gemini-cli/settings.json` > extensions. Events: `SessionStart`, `SessionEnd`, `BeforeAgent`, `AfterAgent`, `BeforeModel`, `AfterModel`, `BeforeToolSelection`, `BeforeTool`, `AfterTool`, `PreCompress`, `Notification`. Base payload: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `timestamp`; tool events add `tool_name`, `tool_input`, `tool_response`, `mcp_context`; `BeforeAgent` adds `prompt`; `BeforeModel`/`AfterModel` add `llm_request` (`model`, `messages`, `config`). Env: `GEMINI_SESSION_ID`, `GEMINI_PROJECT_DIR`, `GEMINI_CWD`. |
| Todo / plan tool | `write_todos` input `{todos:[{description,status:"pending"\|"in_progress"\|"completed"\|"cancelled"\|"blocked"}]}`; session-scoped. **Observable:** `AfterTool` matcher `write_todos` (and `BeforeTool` for the input). |
| Sub-agents | The hook event list has **no** `SubagentStart`/`SubagentStop`. Subagents run in isolated loops and are invoked through tools (e.g. `codebase_investigator`, custom `@agent`); whether their tool calls fire the parent’s hooks with a child identifier is **unverified**. There is no documented child session id or parent env var. Agent frontmatter can pin `model`. |
| Model / effort | `BeforeModel.llm_request.model` is the exact request model; `llm_request.config` carries generation params. A first-class reasoning-effort/thinking-level field is **unverified**; `BeforeModel` can rewrite the request, so observing it is also a capture opportunity. |
| Session identity | `session_id` is stable across prompts; sessions are stored per project and can be resumed with `--resume` / `--resume <uuid>` / `/resume`; `SessionStart.source` = `startup\|resume\|clear`; `SessionEnd.reason` = `exit\|clear\|logout\|prompt_input_exit\|other`. A `/clear` starting a new session id follows from the `clear` source/end pair, but the id change itself is **unverified**. Todos are session-scoped. |
| Repo today / gaps | `hook-config.ts` wires BeforeAgent, BeforeModel, SessionStart, AfterTool (`write_todos`), PreCompress, SessionEnd; normalizer reads `session_id` and `llm_request.model`. **Gaps:** no subagent capture, no effort/thinking level, `blocked`/`cancelled` statuses are not mapped (`STATUS` lacks `blocked`), `AfterAgent`/`AfterModel` are unused, and `SessionEnd` is advisory/best-effort. |

## Cline

Docs: [hooks (legacy file hooks)](https://github.com/cline/cline/blob/main/.clinerules/hooks/README.md) · [SDK plugins](https://docs.cline.bot/sdk/plugins) · [deprecations](https://docs.cline.bot/resources/deprecations)

| Contract | Findings |
| --- | --- |
| Hook mechanism | Two generations. **Legacy file hooks:** executable files named after the event in `.clinerules/hooks/` (workspace) or `~/Documents/Cline/Hooks/` (global), macOS/Linux only, JSON on stdin/stdout. Events: `TaskStart`, `TaskResume`, `TaskCancel`, `TaskComplete` (marked “coming soon”), `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PreCompact` (coming soon). **Current SDK plugins:** `AgentPlugin` with `hooks.beforeRun/afterRun/beforeModel/afterModel/beforeTool/afterTool/onEvent`, loaded via `pluginPaths` or `cline plugin install`; hooks get a runtime snapshot (agent id, conversation id, iteration, messages, usage). There is no `hooks.json` and no VS Code settings hook file. |
| Todo / plan tool | No current todo/plan tool is documented. Cline’s old “Focus Chain” todo list is deprecated and removed from the current harness; the legacy `update_todo_list`/`task_progress` behavior is gone. SDK `beforeTool`/`afterTool` can observe whatever tools the harness does emit, but there is no documented plan payload to map. |
| Sub-agents | None. Cline is one task/one agent; SDK plugins are per-session workers, not child agents. No spawn/stop events, no parent ids. |
| Model / effort | Legacy hook payloads contain `taskId`, `hookName`, `workspaceRoots`, `userId`, tool data — **no model id and no effort**. SDK `beforeModel` receives the request and may expose the model (field-level **unverified**). Task metadata/API history may persist the model, but the exact file/key is **unverified**. |
| Session identity | `taskId` is the identity, stable across prompts within a task; `TaskStart` fires for a new task, `TaskResume` for a resumed one, `TaskCancel` for cancellation. New task ⇒ new id. There is no legacy session-end event (TaskComplete is “coming soon”); SDK `afterRun` is the end signal. |
| Repo today / gaps | `setup.ts` registers Cline for MCP only (`hooks:false`); no hook/plugin capture, no todo, no model. **Gaps:** a Cline adapter must choose SDK plugin (current) or legacy file hooks, and must add `taskId`-scoped presence plus `afterRun`/`TaskCancel` end handling. |

## Command Code

Docs: [Command Code docs](https://commandcode.ai/docs) (hooks, tools, sessions) · [custom agents](https://commandcode.ai/docs/core-concepts/custom-agents)

| Contract | Findings |
| --- | --- |
| Hook mechanism | `hooks` in `settings.json`: user `~/.commandcode/settings.json`, project `.commandcode/settings.json` (project wins). Only four events: `SessionStart`, `PreToolUse`, `PostToolUse`, `Stop`. Payload: `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `permission_mode`; tool events add `tool_use_id`, `tool_name`, `tool_display_name`, `tool_input`, `tool_response`; `SessionStart` adds `source` (`startup\|resume\|clear`). Env: `COMMANDCODE_SESSION_ID`, `COMMANDCODE_HOOK_EVENT`, `COMMANDCODE_PROJECT_DIR`. Hooks are skipped entirely in plan mode. **Mods** are the extension seam for everything else: `cmd.hooks({onSessionStart,onSessionEnd,onTurnStart,onTurnEnd,onRunEnd,beforeToolCall,afterToolCall,beforeModelRequest,prepareNextTurn,…})` and `cmd.on(event,…)`. |
| Todo / plan tool | `todo_write` input `{todos:[{content,status:"pending"\|"in_progress"\|"completed",activeForm?,id?}]}`, provided by the opt-in `todos` mod (`cmd mods enable todos`). **Not observable by hooks** — hook tool support is limited to Shell/Read/Write/Edit display names; use a mod’s `beforeToolCall`/`afterToolCall` or the `tool_queued`/`tool_completed` events. The durable `task_create/task_update/task_list/task_get` ledger is also visible to mods. |
| Sub-agents | Mod events `subagent_start`/`subagent_stop` bracket the `agent` tool: `{toolCallId, subagentType}` (+ `tokensUsed` on stop), with `subagent_progress` per child tool call. `tool_queued` carries the original agent call input; the `agent` result carries `agent_id`. Parent identity is the mod’s `ModContext.session`/`sessionId`; there is no child env var. |
| Model / effort | Hooks do not expose model or effort. Session `meta.json` stores the model; transcript JSONL entries include model and effort changes. Mods can observe exact values: `model_request_start/end` carry `model`, `beforeModelRequest` receives `model`, and `prepareNextTurn` returns `{model?, effort?}`. Exact JSONL entry keys are **unverified**; prefer the mod events. |
| Session identity | `session_id` is stable for the CLI session. `/clear` starts a new session (old one remains resumable), `-r/--resume` keeps the same id, `--fork-session`/`/fork` creates a new id with `meta.parentSessionId`, `/clone` records `parentSession` in the header. Transcript: `~/.commandcode/projects/<project-slug>/<session-id>.jsonl` plus `<id>.meta.json`. |
| Repo today / gaps | **Nothing.** `SETUP_TARGETS` has no Command Code entry, `HookHarness` excludes it, and `mcp/src/capture` has no adapter. This is greenfield despite the harness exposing all five contracts (hooks for tools/turn/session, mods for model/subagents/todos, JSONL/meta for fallback). |

## T3 Code (orchestration v2, brief)

Docs: [orchestration v2](https://github.com/pingdotgg/t3code/tree/main/docs/orchestration-v2) · [ids/correlation](https://github.com/pingdotgg/t3code/blob/main/docs/orchestration-v2/entity-ids-and-correlation.md) · [thread lineage](https://github.com/pingdotgg/t3code/blob/main/docs/orchestration-v2/thread-lineage-and-context-transfer.md)

| Contract | Findings |
| --- | --- |
| Mechanism | T3 Code is an orchestration/control plane, not a harness to install hooks into. V2 normalizes provider protocols (Codex app-server is the richest; weaker providers get app-owned ids and capability flags) into an event store, execution graph, and conversation projection. Its integration surface is the orchestrator MCP server, not a shell hook. |
| Todo / plan | Plans, approvals, tools, checkpoints, and subagents are all execution nodes/items in the graph; Codex `plan_item` is one provider item. No cross-provider todo contract is documented. |
| Sub-agents | Subagents are child execution nodes with `parentNodeId`; native child provider turns keep their own `providerTurnId` and are never remapped to the parent. Cross-provider subagents are app-created child threads/runs with `subagent_spawn`/`subagent_result` relationships. Child completion never closes the parent run. |
| Model / effort | Carried in provider session config/normalized runtime events; exact field names are **unverified** in the public docs. Provider identity is always scoped (`provider + providerSessionId + nativeThreadRef`). |
| Session identity | `AppThread` is the user-visible conversation; each user turn is a `Run`; `ExecutionNode`s form the work tree; `ProviderSessionId`/`ProviderThreadId`/`ProviderTurnId` are optional refs. Correlation is scoped and replay-deterministic; provider ids are never app identity. |
| Repo today / gaps | No T3 adapter, and none is needed for Live capture. If T3 becomes a source, ingest its normalized event stream (or orchestrator MCP reads) rather than scraping provider transcripts. |

## Repo coverage summary

`cli/src/integration` has five harnesses (`claude-code`, `codex`, `opencode`, `cursor`,
`gemini-cli`). `mcp/src/capture` is narrower: only `claude-code`, `codex-cli`, `cursor`
normalizers, and its event union has lifecycle/tool/subagent events but **no plan/todo
event, no effort field, and no Task-tool handling**. Todo capture exists only in the CLI
hook path (`mapNativeTodos`) and supports list-shaped `TodoWrite`/`update_plan`/
`write_todos`/`todowrite` payloads. Cline and Command Code are absent from both layers;
T3 is absent by design.

## Recommended capture path

1. **One normalized envelope.** `{harness, nativeSessionId, nativeAgentId?,
   parentNativeSessionId?, event, at, model?, effort?, payload}` with events
   `session.start|end`, `turn.start|end`, `tool.start|end`, `plan.updated`,
   `subagent.start|stop`, `model.changed`. Server derives presence, stage, and progress;
   hooks never write prose.
2. **Prefer native push, in this order:** Cursor hooks (richest identity: `model_id`,
   `model_params` effort, `parent_conversation_id`) → Claude Code hooks (`effort.level`,
   `SessionStart.model`, `PostModelSwitch.to_model`, Task events) → Codex hooks (`model`,
   `update_plan`, `agent_id`) → opencode plugin (`parentID`, `todo.updated`, `chat.message`
   model/variant) → Command Code mod (model events, `subagent_*`, `todo_write`) → Gemini
   hooks (`llm_request.model`, `write_todos`) → Cline SDK plugin/file hooks (weakest: no
   model, no todos, no subagents).
3. **Plan capture:** read the list-shaped tools where they exist. For Claude’s Task tools,
   rebuild the list from `PostToolUse` (`TaskCreate` + `TaskUpdate` + `ToolOutput`/`TaskList`)
   and use `TaskCreated`/`TaskCompleted` as change signals; never call a tool to read state.
   Treat `todo_write` in Command Code and `update_todo_list` in old Cline as mod/SDK-only.
4. **Sub-agent topology:** persist the native parent id at start (Claude/Codex
   `session_id` + `agent_id`; opencode `parentID`; Cursor `parent_conversation_id`;
   Command Code mod `toolCallId`). Cursor `subagentStop` has no id — correlate by
   `agent_transcript_path`, else FIFO per `subagent_type`; Gemini exposes no subagent hooks.
5. **Model / effort:** never infer from display names. Use Cursor `model_id` +
   `model_params[effort]`; Claude `effort.level` and `PostModelSwitch.to_model`; Codex
   `model` plus `model_reasoning_effort`/`TurnContext`; opencode `modelID` + `variant`;
   Command Code mod `model_request_*`/`prepareNextTurn`; Gemini `llm_request.model`.
   Transcripts are a fallback only (Claude assistant `model`, Codex `TurnContext`,
   Command Code `meta.json`/JSONL).
6. **Liveness:** `Stop`, `session.idle`, `turn_end`, and `AfterAgent` are **turn** ends.
   Only `SessionEnd`, `session.deleted`, Cline `afterRun`/`TaskCancel`, and Command Code
   `onSessionEnd`/process exit close a presence. Reuse one presence per native session id;
   do not open a new card per prompt.
7. **Repo work this implies:** extend `HookHarness`/`SETUP_TARGETS`; add
   `TaskCreate`/`TaskUpdate`/`TaskList` matchers and list reconstruction; read Cursor
   `model_params` and make `subagentStop` correlate; read Codex `TurnContext` effort; add
   `plan.updated` to `CaptureEventName`; add opencode/Gemini/Cline/Command Code adapters to
   `mcp/src/capture`; and verify hook trust/enablement in `doctor` (Codex `/hooks`,
   Cline “Enable Hooks”, Command Code plan-mode skip).

---
Summary: native push covers most contracts on Claude/Codex/Cursor/opencode/Gemini/Command Code; Cline and T3 do not expose a usable harness hook surface.
Claude and Codex lead on plans/subagents, but the repo only maps TodoWrite/update_plan and misses Task tools and per-turn effort; Cursor has the best model/effort payload yet drops subagentStop for lack of an id.
opencode and Command Code need plugin/mod capture for model, todos and subagents; Gemini has todos and model but no subagent hooks; Cline has no todo, model, or subagent contract.
Capture should be one normalized event stream (session/turn/tool/plan/subagent/model) from hooks/plugins/mods, with transcripts only as fallback and turn-end signals never treated as session end.
Highest-leverage repo work: add plan.updated plus Task-tool reconstruction, fix Cursor subagentStop/model_params, read Codex TurnContext effort, and add opencode/Gemini/Cline/Command Code adapters.
