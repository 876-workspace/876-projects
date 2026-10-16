import type {
  GuardHookEvent,
  HarnessAdapter,
  NormalizedToolCall,
} from './types'

function asRecord(payload: unknown): Record<string, unknown> | null {
  if (typeof payload !== 'object' || payload === null) return null
  return payload as Record<string, unknown>
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function normalizeEvent(value: string | null): GuardHookEvent {
  switch (value) {
    case 'PreToolUse':
    case 'BeforeTool':
    case 'preToolUse':
      return 'PreToolUse'
    case 'SessionStart':
    case 'sessionStart':
      return 'SessionStart'
    case 'PostToolUse':
    case 'AfterTool':
    case 'postToolUse':
      return 'PostToolUse'
    case 'Stop':
    case 'stop':
      return 'Stop'
    case 'SessionEnd':
    case 'sessionEnd':
      return 'SessionEnd'
    case 'SubagentStart':
    case 'subagentStart':
      return 'SubagentStart'
    case 'SubagentStop':
    case 'subagentStop':
      return 'SubagentStop'
    case 'TaskCreated':
    case 'TaskCompleted':
      return value
    default:
      return 'other'
  }
}

/**
 * Claude Code hook payloads (first-party hooks reference): stdin JSON with
 * session_id, hook_event_name, tool_name/tool_input/tool_use_id on
 * PreToolUse, and agent_id/agent_type inside subagents.
 */
export const claudeCodeAdapter: HarnessAdapter = {
  id: 'claude-code',
  parse(payload: unknown): NormalizedToolCall | null {
    const record = asRecord(payload)
    if (!record) return null
    const sessionId = asString(record['session_id'])
    const event = normalizeEvent(asString(record['hook_event_name']))
    if (!sessionId) return null
    if (event === 'PreToolUse' && !asString(record['tool_name'])) return null
    return {
      harness: 'claude-code',
      event,
      sessionId,
      agentId: asString(record['agent_id']),
      toolName: asString(record['tool_name']),
      toolInput: record['tool_input'] ?? null,
      toolUseId: asString(record['tool_use_id']),
      cwd: asString(record['cwd']),
      transcriptPath: asString(record['transcript_path']),
    }
  },
}

/**
 * Codex hook payloads (first-party hooks reference): stdin JSON with
 * session_id (parent id inside subagents), turn_id, tool_name (canonical:
 * Bash, apply_patch, mcp__...), tool_use_id, tool_input.
 */
export const codexAdapter: HarnessAdapter = {
  id: 'codex',
  parse(payload: unknown): NormalizedToolCall | null {
    const record = asRecord(payload)
    if (!record) return null
    const sessionId = asString(record['session_id'])
    const event = normalizeEvent(asString(record['hook_event_name']))
    if (!sessionId) return null
    if (event === 'PreToolUse' && !asString(record['tool_name'])) return null
    return {
      harness: 'codex',
      event,
      sessionId,
      agentId: asString(record['agent_id']),
      toolName: asString(record['tool_name']),
      toolInput: record['tool_input'] ?? null,
      toolUseId: asString(record['tool_use_id']),
      cwd: asString(record['cwd']),
      transcriptPath:
        asString(record['transcript_path']) ??
        (record['transcript_path'] === null ? null : null),
    }
  },
}

/**
 * Muse hook payloads (first-party hook-events reference): stdin JSON with
 * session_id, tool_name, tool_input (parsed JSON, raw string, or {}),
 * tool_use_id. Subagent events carry subagent_id/child_session_id.
 */
export const museCodeAdapter: HarnessAdapter = {
  id: 'muse-code',
  parse(payload: unknown): NormalizedToolCall | null {
    const record = asRecord(payload)
    if (!record) return null
    const sessionId = asString(record['session_id'])
    const event = normalizeEvent(asString(record['hook_event_name']))
    if (!sessionId) return null
    if (event === 'PreToolUse' && !asString(record['tool_name'])) return null
    return {
      harness: 'muse-code',
      event,
      sessionId,
      agentId: asString(record['subagent_id']) ?? asString(record['agent_id']),
      toolName: asString(record['tool_name']),
      toolInput: record['tool_input'] ?? null,
      toolUseId: asString(record['tool_use_id']),
      cwd: asString(record['cwd']),
      transcriptPath: asString(record['transcript_path']),
    }
  },
}

/**
 * Gemini CLI hook payloads (first-party hooks reference): stdin JSON with
 * session_id, transcript_path, hook_event_name (SessionStart, BeforeTool,
 * AfterTool, ...), tool_name/tool_input on tool events. No tool_use_id:
 * reconciliation matches on tool plus time window. Hook timeouts are
 * milliseconds; shell executes via sh on macOS/Linux.
 */
export const geminiCliAdapter: HarnessAdapter = {
  id: 'gemini-cli',
  parse(payload: unknown): NormalizedToolCall | null {
    const record = asRecord(payload)
    if (!record) return null
    const sessionId = asString(record['session_id'])
    const event = normalizeEvent(asString(record['hook_event_name']))
    if (!sessionId) return null
    if (event === 'PreToolUse' && !asString(record['tool_name'])) return null
    return {
      harness: 'gemini-cli',
      event,
      sessionId,
      agentId: asString(record['agent_id']),
      toolName: asString(record['tool_name']),
      toolInput: record['tool_input'] ?? null,
      toolUseId: null,
      cwd: asString(record['cwd']),
      transcriptPath: asString(record['transcript_path']),
    }
  },
}

/**
 * Cursor native hook payloads (first-party hooks reference): stdin JSON
 * with conversation_id (stable native session id), generation_id,
 * hook_event_name (sessionStart, preToolUse, postToolUse, ...),
 * tool_name/tool_input/tool_use_id on tool events. Tool types: Shell,
 * Read, Write, Grep, Delete, Task, MCP:<tool>.
 */
export const cursorAdapter: HarnessAdapter = {
  id: 'cursor',
  parse(payload: unknown): NormalizedToolCall | null {
    const record = asRecord(payload)
    if (!record) return null
    const sessionId =
      asString(record['conversation_id']) ?? asString(record['session_id'])
    const event = normalizeEvent(asString(record['hook_event_name']))
    if (!sessionId) return null
    if (event === 'PreToolUse' && !asString(record['tool_name'])) return null
    return {
      harness: 'cursor',
      event,
      sessionId,
      agentId: asString(record['agent_id']),
      toolName: asString(record['tool_name']),
      toolInput: record['tool_input'] ?? null,
      toolUseId: asString(record['tool_use_id']),
      cwd:
        asString(record['cwd']) ??
        (Array.isArray(record['workspace_roots'])
          ? asString(record['workspace_roots'][0])
          : null),
      transcriptPath: asString(record['transcript_path']),
    }
  },
}

/**
 * Copilot CLI hook payloads (first-party hooks reference): the PascalCase
 * PreToolUse surface reuses the Claude Code field shape (session_id,
 * hook_event_name, cwd, tool_name, tool_input) with Claude tool names
 * (Bash, Read, Write, Edit, Grep, Glob, WebFetch, WebSearch,
 * AskUserQuestion, TodoWrite, Agent). No tool_use_id: reconciliation
 * matches on tool plus time window. Command hooks fail closed on errors
 * but timeouts always fail open, so the guard deadline is the control.
 */
export const copilotCliAdapter: HarnessAdapter = {
  id: 'copilot-cli',
  parse(payload: unknown): NormalizedToolCall | null {
    const record = asRecord(payload)
    if (!record) return null
    const sessionId = asString(record['session_id'])
    const event = normalizeEvent(asString(record['hook_event_name']))
    if (!sessionId) return null
    if (event === 'PreToolUse' && !asString(record['tool_name'])) return null
    return {
      harness: 'copilot-cli',
      event,
      sessionId,
      agentId: asString(record['agent_id']),
      toolName: asString(record['tool_name']),
      toolInput: record['tool_input'] ?? null,
      toolUseId: null,
      cwd: asString(record['cwd']),
      transcriptPath: asString(record['transcript_path']),
    }
  },
}

export const HARNESS_ADAPTERS: Record<string, HarnessAdapter> = {
  'claude-code': claudeCodeAdapter,
  codex: codexAdapter,
  'muse-code': museCodeAdapter,
  'gemini-cli': geminiCliAdapter,
  cursor: cursorAdapter,
  'copilot-cli': copilotCliAdapter,
}

export function adapterFor(id: string): HarnessAdapter | null {
  return HARNESS_ADAPTERS[id] ?? null
}
