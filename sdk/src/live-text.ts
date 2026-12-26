/**
 * The live records as short text, one line for each record. The command line and
 * MCP print the same text. Expanded records do not change it.
 */
import { liveText } from './types/live-records.js'
import type {
  LiveAgentCounts,
  LiveAgentRecord,
  LiveCursorList,
  LiveDeleted,
  LiveList,
  LiveOrchestrator,
  LiveTodo,
} from './types/live-records.js'

const TITLE = 48
const CURRENT_TODO = 36
const MARKS: Record<string, string> = {
  pending: ' ',
  in_progress: '>',
  done: 'x',
  skipped: '-',
}
const COUNTED = ['running', 'queued', 'failed', 'finished'] as const

const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim()
const cut = (value: string, max: number) => liveText(oneLine(value), max)
const joined = (parts: (string | null | undefined)[], by = ' ') =>
  parts.filter(Boolean).join(by)

const agentCounts = (counts: LiveAgentCounts) => {
  const found = COUNTED.filter((state) => counts[state] > 0).map(
    (state) => `${counts[state]} ${state}`
  )
  return found.length ? `agents ${found.join(', ')}` : null
}

function sessionLine(record: LiveOrchestrator | LiveAgentRecord): string {
  const agent = record.object === 'live.agent' ? record : null
  const issues =
    record.object === 'live.agent'
      ? record.issue_key
      : record.issue_keys.join(',')
  const runs = agent?.queue?.reason
    ? agent.queue.reason
    : joined(
        [record.harness, record.model, record.effort, record.account],
        ', '
      )
  const { done, total } = record.todo_counts
  const progress = joined(
    [
      agentCounts(record.agent_counts),
      total > 0
        ? joined([
            `todos ${done}/${total}`,
            record.current_todo && cut(record.current_todo.title, CURRENT_TODO),
          ])
        : null,
    ],
    '; '
  )
  return joined([
    record.id,
    record.state,
    record.health === 'active' ? null : record.health,
    issues,
    cut(record.title, TITLE),
    runs ? `[${oneLine(runs)}]` : null,
    progress,
    agent && agent.parent !== agent.orchestrator
      ? `under ${agent.parent}`
      : null,
  ])
}

const todoLine = (todo: LiveTodo) =>
  `[${MARKS[todo.status] ?? ' '}] ${cut(todo.title, TITLE)}`

function lines<T extends { id: string }>(
  list: LiveList<T>,
  line: (record: T) => string,
  empty: string
): string {
  const last = list.data.at(-1)
  if (!last) return empty
  return [
    ...list.data.map(line),
    ...(list.has_more ? [`More: continue after ${last.id}.`] : []),
  ].join('\n')
}

export function formatLiveOrchestrators(
  list: LiveList<LiveOrchestrator>
): string {
  return lines(list, sessionLine, 'No agents running.')
}

export function formatLiveAgents(list: LiveList<LiveAgentRecord>): string {
  return lines(list, sessionLine, 'No agents.')
}

export function formatLiveTodos(list: LiveList<LiveTodo>): string {
  return lines(list, todoLine, 'No todos.')
}

function changeLine(
  record: LiveOrchestrator | LiveAgentRecord | LiveDeleted
): string {
  if ('deleted' in record) return `${record.id} gone`
  // A newer API can add kinds of record, which the client keeps as they are.
  return record.object === 'live.orchestrator' || record.object === 'live.agent'
    ? sessionLine(record)
    : `${(record as { id?: string }).id ?? 'A record'} changed`
}

/** Changes cannot be continued: past the limit the list is read again. */
export function formatLiveChanges(
  list: LiveCursorList<LiveOrchestrator | LiveAgentRecord | LiveDeleted>
): string {
  const found = list.data.map(changeLine)
  if (list.has_more)
    found.push('More changed than the limit: read the list again.')
  return found.join('\n') || 'Nothing changed.'
}
