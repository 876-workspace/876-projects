import { basename } from 'node:path'

import type { AgentActivityInput } from '@876/projects/agent-activity'
import { sanitizeActivityText } from '@876/projects/agent-activity'

import {
  deriveToolActivity,
  planActivity,
} from '../integration/hook-activity.js'
import { mapNativeTodos } from '../integration/hook-normalize.js'

export type CodexActivityUpdate = {
  activity?: AgentActivityInput
  tasks?: {
    title: string
    status: 'pending' | 'in_progress' | 'done' | 'skipped'
  }[]
}

type RecordValue = Record<string, unknown>
type DerivedCodexActivity = {
  text: string
  kind: AgentActivityInput['kind']
  source: AgentActivityInput['source']
  title?: string
}

const record = (value: unknown): RecordValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RecordValue)
    : {}

function parseObject(value: unknown): RecordValue {
  if (typeof value !== 'string') return record(value)
  try {
    return record(JSON.parse(value))
  } catch {
    return {}
  }
}

function basenameActivity(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  const name = basename(value)
  return /^[\w.@+ -]{1,80}$/.test(name) ? name : null
}

// Codex documents `exec --json` for non-interactive runs; verified 2026-11-06.
// Keep event details local and derive the same bounded signals used by hooks.
export class CodexActivityObserver {
  private buffer = ''
  private lastSentAt = 0
  private lastKind: AgentActivityInput['kind'] | undefined

  constructor(
    private readonly update: (input: CodexActivityUpdate) => Promise<unknown>,
    private readonly now: () => number = Date.now
  ) {}

  push(chunk: string): void {
    this.buffer += chunk
    const lines = this.buffer.split(/\r?\n/)
    this.buffer = lines.pop() ?? ''
    for (const line of lines) void this.handleLine(line)
  }

  private async handleLine(line: string): Promise<void> {
    let event: RecordValue
    try {
      event = record(JSON.parse(line))
    } catch {
      return
    }

    const type = typeof event.type === 'string' ? event.type : ''
    const item = record(event.item)
    const eventType = type === 'item.started' ? String(item.type ?? '') : type
    const activity = this.activity(eventType, event, item)
    const plan = this.plan(eventType, event, item)
    const tasks = plan
      ? plan.map(({ title, status }) => ({ title, status }))
      : undefined

    if (activity && this.shouldSend(activity.kind)) {
      const text = sanitizeActivityText(activity.text)
      if (text) {
        const at = Math.floor(this.now() / 1000)
        this.lastSentAt = this.now()
        this.lastKind = activity.kind
        await this.update({
          ...(tasks ? { tasks } : {}),
          activity: {
            text,
            kind: activity.kind,
            source: activity.source,
            at,
            ...(activity.title
              ? { title: sanitizeActivityText(activity.title, 80) ?? undefined }
              : {}),
          },
        }).catch(() => undefined)
        return
      }
    }

    if (tasks) await this.update({ tasks }).catch(() => undefined)
  }

  private shouldSend(kind: AgentActivityInput['kind']): boolean {
    const elapsed = this.now() - this.lastSentAt
    if (this.lastKind === undefined || elapsed >= 5000) return true
    return kind !== this.lastKind && elapsed >= 1000
  }

  private activity(
    type: string,
    event: RecordValue,
    item: RecordValue
  ): DerivedCodexActivity | null {
    if (
      type === 'turn.started' ||
      type === 'agent_reasoning' ||
      type === 'reasoning'
    )
      return { text: 'Thinking', kind: 'thinking', source: 'harness' }

    if (type === 'exec_command_begin' || type === 'command_execution') {
      const command = event.command ?? item.command
      const derived = deriveToolActivity('Bash', { command })
      return derived
        ? { ...derived, source: 'tool' }
        : { text: 'Running a command', kind: 'running', source: 'tool' }
    }

    if (type === 'patch_apply_begin' || type === 'file_change') {
      const changes = Array.isArray(item.changes) ? item.changes : []
      const first = record(changes[0])
      const name = basenameActivity(event.path ?? event.file_path ?? first.path)
      return {
        text: name ? `Editing ${name}` : 'Editing files',
        kind: 'editing',
        source: 'tool',
      }
    }

    if (type === 'read_file_begin' || type === 'search_begin') {
      const name = basenameActivity(event.path ?? event.file_path)
      return type === 'read_file_begin'
        ? {
            text: name ? `Reading ${name}` : 'Reading files',
            kind: 'reading',
            source: 'tool',
          }
        : { text: 'Searching code', kind: 'searching', source: 'tool' }
    }

    if (
      type === 'mcp_tool_call' ||
      type === 'custom_tool_call' ||
      type === 'function_call' ||
      type === 'update_plan'
    ) {
      const tool =
        type === 'update_plan'
          ? 'update_plan'
          : String(item.tool ?? event.tool ?? item.name ?? event.name ?? '')
      const input = parseObject(
        item.arguments ?? event.arguments ?? item.input ?? event.input ?? event
      )
      if (/update_plan|todo/i.test(tool)) {
        const inProgress = mapNativeTodos(tool, input)?.find(
          (todo) => todo.status === 'in_progress'
        )
        const text = inProgress?.activeForm ?? inProgress?.title
        const plan = text ? planActivity(text) : null
        return plan
          ? { ...plan, source: 'plan', title: plan.text }
          : { text: 'Updating plan', kind: 'thinking', source: 'plan' }
      }
      const derived = deriveToolActivity(tool, input)
      return derived ? { ...derived, source: 'tool' } : null
    }

    return null
  }

  private plan(type: string, event: RecordValue, item: RecordValue) {
    if (
      type !== 'mcp_tool_call' &&
      type !== 'custom_tool_call' &&
      type !== 'function_call' &&
      type !== 'update_plan'
    )
      return null
    const tool =
      type === 'update_plan'
        ? 'update_plan'
        : String(item.tool ?? event.tool ?? item.name ?? event.name ?? '')
    if (!/update_plan|todo/i.test(tool)) return null
    const input = parseObject(
      item.arguments ?? event.arguments ?? item.input ?? event.input ?? event
    )
    return mapNativeTodos(tool, input)
  }
}
