/**
 * Per-harness hook payload normalizers. Every harness spells its events and
 * payload fields differently; hooks only ever see the normalized shape.
 */
export type HookHarness =
  'claude-code' | 'codex' | 'opencode' | 'cursor' | 'agy' | 'gemini'

export const HOOK_HARNESSES: HookHarness[] = [
  'claude-code',
  'codex',
  'opencode',
  'cursor',
  'agy',
  'gemini',
]

export type HookEvent =
  | {
      kind: 'pre-session'
      nativeId: string
      agentId: string
      toolInput: unknown
    }
  | {
      kind: 'delegate-launch'
      nativeId: string
      payload: unknown
      toolUseId: string
      description?: string
    }
  | {
      kind: 'session-start'
      nativeId: string
      source?: string
      model?: string
      effort?: string
      version?: string
      prompt?: string
      parentNativeId?: string
      role?: string
      transcriptPath?: string
    }
  | { kind: 'prompt'; nativeId: string; prompt: string }
  | {
      kind: 'identity'
      nativeId: string
      model?: string
      effort?: string
      version?: string
      role?: string
      agentId?: string
      transcriptPath?: string
      /** A turn ended, from a harness whose stop carries no `stop` detail. */
      turnEnd?: boolean
      /** Set for a `Stop` event; true when a Stop hook already continued this turn. */
      stop?: { hookActive: boolean }
    }
  | {
      /** Notice-only PostToolUse/AfterTool entry: no bookkeeping, just notices. */
      kind: 'notices'
      nativeId: string
      toolName: string
      toolInput?: unknown
      agentId?: string
    }
  | {
      kind: 'tool'
      nativeId: string
      toolName: string
      toolInput: unknown
      toolResponse: unknown
      agentId?: string
      agentType?: string
      toolUseId?: string
      model?: string
      effort?: string
      transcriptPath?: string
    }
  | {
      /** Agent/Task tool about to launch a sub-agent (PreToolUse). */
      kind: 'agent-launch'
      nativeId: string
      toolUseId: string
      description?: string
      subagentType?: string
      model?: string
      effort?: string
    }
  | {
      kind: 'subagent-start' | 'subagent-stop'
      nativeId: string
      agentId: string
      agentType?: string
      model?: string
      effort?: string
      /** Parent transcript at start; the sub-agent's own transcript at stop. */
      transcriptPath?: string
      agentTranscriptPath?: string
    }
  | { kind: 'pre-compact' | 'post-compact'; nativeId: string }
  | { kind: 'session-end'; nativeId: string }
  | { kind: 'ignore' }

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {}
const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined

function canonicalEvent(event: string): string {
  const key = event.toLowerCase().replace(/[^a-z]/g, '')
  const alias: Record<string, string> = {
    sessiondeleted: 'sessionend',
    sessioncreated: 'sessionstart',
    toolexecuteafter: 'posttooluse',
    beforeagent: 'userpromptsubmit',
    aftertool: 'posttooluse',
    precompress: 'precompact',
  }
  return alias[key] ?? key
}

export function normalizeHookPayload(
  harness: HookHarness,
  event: string,
  payload: unknown
): HookEvent {
  const p = rec(payload)
  // antigravity.google/docs/hooks.md, verified 2026-10-27.
  // Stop ends an invocation, not the conversation; no native end/child hooks.
  if (harness === 'agy') {
    const nativeId = str(p.conversationId)
    if (!nativeId) return { kind: 'ignore' }
    const model = str(p.modelName)
    if (event === 'SessionStart')
      return { kind: 'session-start', nativeId, model }
    if (event === 'PreInvocation') return { kind: 'identity', nativeId, model }
    if (event === 'Stop')
      return { kind: 'identity', nativeId, model, turnEnd: true }
    const tool = rec(p.toolCall)
    const toolName = str(tool.name)
    if (event === 'PostToolUse' && toolName && !p.error)
      return {
        kind: 'tool',
        nativeId,
        model,
        toolName,
        toolInput: tool.args,
        toolResponse: undefined,
      }
    return { kind: 'ignore' }
  }
  const nativeId =
    str(p.session_id) ??
    str(p.sessionId) ??
    str(p.conversation_id) ??
    str(p.sessionID)
  if (!nativeId) return { kind: 'ignore' }
  const model = str(p.model) ?? str(rec(p.model).id) ?? str(p.model_id)
  // Claude's effective effort is an object; generic adapters may supply a string.
  // code.claude.com/docs/en/hooks#common-input-fields, verified 2026-10-25.
  const effort =
    str(rec(p.effort).level) ??
    str(p.reasoning_effort) ??
    str(p.effort) ??
    str(p.reasoningEffort)
  // Payloads often omit the model; the transcript records the exact id per turn.
  const transcriptPath = str(p.transcript_path) ?? str(p.transcriptPath)
  switch (canonicalEvent(event)) {
    case 'sessionstart':
      return {
        kind: 'session-start',
        nativeId,
        source: str(p.source),
        model,
        effort,
        ...(str(p.harness_version) ? { version: str(p.harness_version) } : {}),
        ...(str(p.prompt) ? { prompt: str(p.prompt) } : {}),
        ...(str(p.parent_session_id)
          ? { parentNativeId: str(p.parent_session_id) }
          : {}),
        ...(str(p.role) ? { role: str(p.role) } : {}),
        ...(transcriptPath ? { transcriptPath } : {}),
      }
    case 'userpromptsubmit':
      return str(p.prompt)
        ? { kind: 'prompt', nativeId, prompt: str(p.prompt)! }
        : { kind: 'ignore' }
    case 'postmodelswitch':
      return { kind: 'identity', nativeId, model: str(p.to_model) }
    case 'stop':
      return model || effort || transcriptPath
        ? {
            kind: 'identity',
            nativeId,
            model,
            effort,
            agentId: str(p.agent_id),
            ...(transcriptPath ? { transcriptPath } : {}),
            stop: { hookActive: p.stop_hook_active === true },
          }
        : { kind: 'ignore' }
    case 'posttoolusenotices':
    case 'aftertoolnotices': {
      const toolName = str(p.tool_name) ?? str(p.toolName) ?? str(p.tool)
      return toolName
        ? {
            kind: 'notices',
            nativeId,
            toolName,
            toolInput: p.tool_input ?? p.toolInput ?? p.args,
            agentId: str(p.agent_id) ?? str(p.agentId),
          }
        : { kind: 'ignore' }
    }
    case 'posttooluse': {
      const toolName = str(p.tool_name) ?? str(p.toolName) ?? str(p.tool)
      if (!toolName) return { kind: 'ignore' }
      return {
        kind: 'tool',
        nativeId,
        toolName,
        toolInput: p.tool_input ?? p.toolInput ?? p.args,
        toolResponse:
          p.tool_response ?? p.tool_output ?? p.toolResponse ?? p.output,
        agentId: str(p.agent_id) ?? str(p.agentId),
        ...(str(p.agent_type) ? { agentType: str(p.agent_type) } : {}),
        ...(str(p.tool_use_id) ? { toolUseId: str(p.tool_use_id) } : {}),
        model,
        ...(effort ? { effort } : {}),
        ...(transcriptPath ? { transcriptPath } : {}),
      }
    }
    case 'posttoolusefailure': {
      // code.claude.com/docs/en/hooks#posttoolusefailure: a failed or
      // interrupted tool call carries `error` and `is_interrupt`, no response.
      // Only the Agent tool's failure is bookkeeping (it ends the sub-agent).
      const toolName = str(p.tool_name)
      if (!toolName) return { kind: 'ignore' }
      const error = str(p.error)
      return {
        kind: 'tool',
        nativeId,
        toolName,
        toolInput: p.tool_input,
        toolResponse: {
          status: p.is_interrupt === true ? 'interrupted' : 'failed',
          ...(error ? { error } : {}),
        },
        ...(str(p.tool_use_id) ? { toolUseId: str(p.tool_use_id) } : {}),
        model,
        ...(effort ? { effort } : {}),
        ...(transcriptPath ? { transcriptPath } : {}),
      }
    }
    case 'pretooluse': {
      // code.claude.com/docs/en/hooks#agent, verified 2026-10-31: the Agent
      // tool input carries description, subagent_type and an optional model
      // alias. The prompt is deliberately not read.
      const toolName = str(p.tool_name)
      const toolUseId = str(p.tool_use_id)
      const agentId = str(p.agent_id) ?? str(p.agentId)
      if (
        harness === 'claude-code' &&
        toolName &&
        agentId &&
        isProjectsTool(toolName, 'projects_session')
      )
        return {
          kind: 'pre-session',
          nativeId,
          agentId,
          toolInput: p.tool_input,
        }
      if (harness === 'claude-code' && toolName === 'Bash' && toolUseId)
        return {
          kind: 'delegate-launch',
          nativeId,
          payload,
          toolUseId,
          description: str(rec(p.tool_input).description),
        }
      if (!toolName || !toolUseId || !isAgentTool(toolName))
        return { kind: 'ignore' }
      const input = rec(p.tool_input)
      return {
        kind: 'agent-launch',
        nativeId,
        toolUseId,
        ...(str(input.description)
          ? { description: str(input.description)!.slice(0, 200) }
          : {}),
        ...(str(input.subagent_type)
          ? { subagentType: str(input.subagent_type) }
          : {}),
        ...(str(input.model) ? { model: str(input.model) } : {}),
        ...((str(rec(input.effort).level) ?? str(input.effort))
          ? { effort: str(rec(input.effort).level) ?? str(input.effort) }
          : {}),
      }
    }
    case 'subagentstart':
    case 'subagentstop': {
      const agentId = str(p.agent_id) ?? str(p.subagent_id) ?? str(p.subagentId)
      if (!agentId) return { kind: 'ignore' }
      return {
        kind:
          canonicalEvent(event) === 'subagentstart'
            ? 'subagent-start'
            : 'subagent-stop',
        nativeId,
        agentId,
        agentType:
          str(p.agent_type) ?? str(p.subagent_type) ?? str(p.agentType),
        model,
        ...(effort ? { effort } : {}),
        ...(transcriptPath ? { transcriptPath } : {}),
        ...(str(p.agent_transcript_path)
          ? { agentTranscriptPath: str(p.agent_transcript_path) }
          : {}),
      }
    }
    case 'precompact':
      return { kind: 'pre-compact', nativeId }
    case 'postcompact':
      return { kind: 'post-compact', nativeId }
    case 'sessionend':
      return { kind: 'session-end', nativeId }
    default:
      // Stop fires every turn in most harnesses; it never ends a session.
      return { kind: 'ignore' }
  }
}

/** Claude Code names its sub-agent tool Agent (formerly Task). */
export function isAgentTool(toolName: string): boolean {
  return toolName === 'Agent' || toolName === 'Task'
}

export type TodoStatus = 'pending' | 'in_progress' | 'done' | 'skipped'
export interface MappedTodo {
  title: string
  status: TodoStatus
  /** Present-tense text Claude Code shows while the item runs. Local only. */
  activeForm?: string
}

export const NATIVE_TODO_TOOLS = [
  'TodoWrite',
  'update_plan',
  'write_todos',
  'todowrite',
  // Antigravity (agy): its native checklist tool, `{ steps: [{ title, status }] }`.
  'update_steps',
]

const STATUS: Record<string, TodoStatus> = {
  pending: 'pending',
  todo: 'pending',
  in_progress: 'in_progress',
  inprogress: 'in_progress',
  completed: 'done',
  complete: 'done',
  done: 'done',
  cancelled: 'skipped',
  canceled: 'skipped',
  skipped: 'skipped',
  failed: 'skipped',
}

/** Map a native todo tool call to `{title,status}`; null if not a todo tool. */
export function mapNativeTodos(
  toolName: string,
  toolInput: unknown
): MappedTodo[] | null {
  const bare = toolName.split(/__|\./).pop() ?? toolName
  if (!NATIVE_TODO_TOOLS.includes(bare)) return null
  const input = rec(toolInput)
  const list = [input.todos, input.plan, input.items, input.steps].find(
    Array.isArray
  ) as unknown[] | undefined
  if (!list) return null
  const out: MappedTodo[] = []
  for (const raw of list) {
    const item = rec(raw)
    const title = (
      str(item.content) ??
      str(item.step) ??
      str(item.description) ??
      str(item.title) ??
      str(item.text)
    )?.slice(0, 300)
    if (!title) continue
    out.push({
      title,
      status:
        STATUS[(str(item.status) ?? 'pending').toLowerCase()] ?? 'pending',
      ...(str(item.activeForm)
        ? { activeForm: str(item.activeForm)!.slice(0, 300) }
        : {}),
    })
  }
  return out.slice(0, 50)
}

export type TrackedTask = MappedTodo & { id: string }

function taskId(value: unknown): string | undefined {
  return typeof value === 'number' ? String(value) : str(value)
}

/**
 * Applies one incremental task tool call (Claude Code `TaskCreate` /
 * `TaskUpdate`) to the plan kept for the session; null when the tool is not
 * one of them or the call cannot be placed. `TaskCreate` answers with
 * `{task:{id,subject}}`; older builds answer in text ("Task #3 created").
 */
export function applyTaskTool(
  toolName: string,
  toolInput: unknown,
  toolResponse: unknown,
  list: readonly TrackedTask[] = []
): TrackedTask[] | null {
  const bare = toolName.split(/__|\./).pop() ?? toolName
  const input = rec(toolInput)
  if (bare === 'TaskCreate') {
    let response: unknown = toolResponse
    if (typeof toolResponse === 'string') {
      try {
        response = JSON.parse(toolResponse)
      } catch {
        response = { id: /#(\d+)/.exec(toolResponse)?.[1] }
      }
    }
    const result = rec(response)
    const task = rec(result.task)
    const title = (str(task.subject) ?? str(input.subject))?.slice(0, 300)
    if (!title) return null
    const id =
      taskId(task.id) ??
      taskId(result.taskId) ??
      taskId(result.id) ??
      String(list.length + 1)
    return [
      ...list.filter((entry) => entry.id !== id),
      {
        id,
        title,
        status: 'pending' as const,
        ...(str(input.activeForm)
          ? { activeForm: str(input.activeForm)!.slice(0, 300) }
          : {}),
      },
    ].slice(-50)
  }
  if (bare === 'TaskUpdate') {
    const id = taskId(input.taskId)
    if (!id || !list.some((entry) => entry.id === id)) return null
    const raw = str(input.status)?.toLowerCase()
    if (raw === 'deleted') return list.filter((entry) => entry.id !== id)
    const status = raw ? STATUS[raw] : undefined
    return list.map((entry) =>
      entry.id === id
        ? {
            ...entry,
            title: str(input.subject)?.slice(0, 300) ?? entry.title,
            status: status ?? entry.status,
            ...(str(input.activeForm)
              ? { activeForm: str(input.activeForm)!.slice(0, 300) }
              : {}),
          }
        : entry
    )
  }
  return null
}

/** True when the tool name is `base` on the 876 MCP server. */
export function isProjectsTool(toolName: string, base: string): boolean {
  return (
    new RegExp(`(^|__|\\.|:|-|_)${base}$`).test(toolName) &&
    /876/.test(toolName)
  )
}

/** True when the call is the 876 `projects_session` tool with `action: "start"`. */
export function isSessionStartTool(
  toolName: string,
  toolInput?: unknown
): boolean {
  return (
    isProjectsTool(toolName, 'projects_session') &&
    rec(toolInput).action === 'start'
  )
}

/** True when the call is the 876 `projects_workflow` tool running `delegate.start`. */
export function isDelegateTool(toolName: string, toolInput?: unknown): boolean {
  return (
    isProjectsTool(toolName, 'projects_workflow') &&
    rec(toolInput).name === 'delegate.start'
  )
}

/** Find a structured `sessionId` in an MCP tool response of any common shape. */
export function extractSessionId(response: unknown, depth = 0): string | null {
  if (depth > 5 || response === null || response === undefined) return null
  if (typeof response === 'string') {
    const t = response.trim()
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        return extractSessionId(JSON.parse(t), depth + 1)
      } catch {
        return null
      }
    }
    return null
  }
  if (Array.isArray(response)) {
    for (const item of response) {
      const id = extractSessionId(item, depth + 1)
      if (id) return id
    }
    return null
  }
  const r = rec(response)
  const direct = str(r.sessionId)
  if (direct) return direct
  for (const key of [
    'structuredContent',
    'structured_content',
    'content',
    'llmContent',
    'text',
    'result',
    'output',
    'data',
  ]) {
    const id = extractSessionId(r[key], depth + 1)
    if (id) return id
  }
  return null
}
