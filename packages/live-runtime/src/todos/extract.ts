import type { GuardHarness } from '../adapters/types'

/** Normalized native todo item: step text plus status, nothing else. */
export type TodoItem = {
  text: string
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled'
  activeForm?: string
}

export type TodoExtraction =
  | { kind: 'full-list'; items: TodoItem[] }
  | {
      kind: 'task-created'
      taskId: string
      subject: string
      description?: string
    }
  | { kind: 'task-completed'; taskId: string; subject: string }
  | {
      kind: 'task-updated'
      taskId: string
      status?: TodoItem['status']
      subject?: string
    }

const KNOWN_STATUSES: Record<string, TodoItem['status']> = {
  pending: 'pending',
  in_progress: 'in_progress',
  completed: 'completed',
  cancelled: 'cancelled',
  canceled: 'cancelled',
}

const LIST_FIELDS = ['todos', 'plan', 'steps', 'tasks', 'items'] as const
const TEXT_FIELDS = ['text', 'content', 'step', 'title', 'subject'] as const

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return null
  return value as Record<string, unknown>
}

function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim().replace(/\s+/g, ' ')
  if (!text || text.length > 300) return null
  return text
}

function asStatus(value: unknown): TodoItem['status'] | null {
  if (typeof value !== 'string') return null
  return KNOWN_STATUSES[value.trim().toLowerCase()] ?? null
}

function parseInput(input: unknown): Record<string, unknown> | null {
  if (typeof input === 'string') {
    try {
      return asRecord(JSON.parse(input))
    } catch {
      return null
    }
  }
  return asRecord(input)
}

function extractList(input: unknown): TodoItem[] | null {
  const record = parseInput(input)
  if (!record) return null
  for (const field of LIST_FIELDS) {
    const list = record[field]
    if (!Array.isArray(list)) continue
    if (list.length > 100) return null
    const items: TodoItem[] = []
    for (const entry of list) {
      const row = asRecord(entry)
      if (!row) return null
      let text: string | null = null
      for (const textField of TEXT_FIELDS) {
        text = asText(row[textField])
        if (text) break
      }
      const status = asStatus(row['status'])
      if (!text || !status) return null
      const activeForm = asText(row['activeForm'])
      items.push(activeForm ? { text, status, activeForm } : { text, status })
    }
    return items
  }
  return null
}

function asId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const id = value.trim()
  return id && id.length <= 200 ? id : null
}

/**
 * Extract a todo snapshot from a PostToolUse (or Task event) payload.
 * Returns null when the shape is unrecognized so the mirror skips instead
 * of syncing garbage. Never reads transcripts or reasoning.
 */
export function extractTodos(
  harness: GuardHarness,
  event: string,
  toolName: string | null,
  toolInput: unknown,
  raw: Record<string, unknown>
): TodoExtraction | null {
  if (harness === 'claude-code' && event === 'TaskCreated') {
    const taskId = asId(raw['task_id'])
    const subject = asText(raw['task_subject'])
    if (!taskId || !subject) return null
    const description = asText(raw['task_description'])
    return description
      ? { kind: 'task-created', taskId, subject, description }
      : { kind: 'task-created', taskId, subject }
  }
  if (harness === 'claude-code' && event === 'TaskCompleted') {
    const taskId = asId(raw['task_id'])
    const subject = asText(raw['task_subject'])
    if (!taskId || !subject) return null
    return { kind: 'task-completed', taskId, subject }
  }
  if (event !== 'PostToolUse') return null
  if (harness === 'claude-code' && toolName === 'TaskUpdate') {
    const record = parseInput(toolInput)
    if (!record) return null
    const taskId =
      asId(record['taskId']) ?? asId(record['task_id']) ?? asId(record['id'])
    if (!taskId) return null
    const status = asStatus(record['status'])
    const subject = asText(record['subject'] ?? record['title'])
    if (!status && !subject) return null
    return {
      kind: 'task-updated',
      taskId,
      ...(status ? { status } : {}),
      ...(subject ? { subject } : {}),
    }
  }
  const listTools: Record<GuardHarness, string[]> = {
    'claude-code': ['TodoWrite'],
    codex: ['update_plan'],
    'muse-code': ['write_todos'],
    'gemini-cli': ['write_todos'],
    // Cursor has no documented native todo tool: Projects fallback.
    cursor: [],
    // PascalCase surface reports the runtime update_todo tool as TodoWrite.
    'copilot-cli': ['TodoWrite'],
  }
  if (!toolName || !listTools[harness].includes(toolName)) return null
  const items = extractList(toolInput)
  if (!items) return null
  return { kind: 'full-list', items }
}

/** Server sync status for a normalized native status. */
export function toSyncStatus(
  status: TodoItem['status']
): 'pending' | 'in-progress' | 'completed' | 'canceled' {
  switch (status) {
    case 'in_progress':
      return 'in-progress'
    case 'cancelled':
      return 'canceled'
    default:
      return status
  }
}
