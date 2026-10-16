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
    case 'SessionStart':
    case 'PostToolUse':
    case 'Stop':
    case 'SessionEnd':
    case 'SubagentStart':
    case 'SubagentStop':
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

export const PHASE1_ADAPTERS: Record<string, HarnessAdapter> = {
  'claude-code': claudeCodeAdapter,
  codex: codexAdapter,
  'muse-code': museCodeAdapter,
}

export function adapterFor(id: string): HarnessAdapter | null {
  return PHASE1_ADAPTERS[id] ?? null
}
