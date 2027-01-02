/**
 * The live records: what the API, command line, MCP and web read about running
 * work. Fields and parameters are snake_case, the same in every layer. Times are
 * Unix seconds. This file is part of the browser contracts, so it imports types
 * only.
 */
import type { AgentActivityKind } from '../agent-activity.js'
import type {
  AgentSessionOutcome,
  AgentSessionStage,
  AgentSessionTaskStatus,
} from './agent-sessions.js'

export type LiveScope = 'mine' | 'team'
export const LIVE_STATES = ['queued', 'running', 'finished', 'failed'] as const
export type LiveState = (typeof LIVE_STATES)[number]
/** How a running agent is doing. */
export type LiveHealth = 'active' | 'idle' | 'stalled'

export interface LiveAgentCounts {
  queued: number
  running: number
  finished: number
  failed: number
  total: number
}
/** An agent under an orchestrator, only what draws its logo. */
export interface LiveAgentPreview {
  state: LiveState
  harness: string | null
  model: string | null
}
export interface LiveTodoCounts {
  done: number
  total: number
}

export interface LiveList<T> {
  object: 'list'
  url: string
  has_more: boolean
  data: T[]
}
/** A list that can be followed: `cursor` goes to `changes`. */
export interface LiveCursorList<T> extends LiveList<T> {
  cursor: string | null
}

export interface LiveProject {
  object: 'project'
  id: string
  key: string
  name: string
}
export interface LiveGoal {
  object: 'goal'
  id: string
  key: string
  name: string
}
export interface LiveIssue {
  object: 'issue'
  id: string
  key: string
  title: string
  status: string
}
export interface LiveBrief {
  object: 'brief'
  id: string
  key: string
  title: string
}
export interface LiveUser {
  object: 'user'
  id: string
  name: string | null
}
export interface LiveReport {
  object: 'execution_report'
  id: string
  status: string
  result: string | null
  title: string
  /** At most 600 characters. */
  summary: string
  submitted_at: number
}

interface LiveSession {
  id: string
  title: string
  state: LiveState
  /** Null unless `state` is `running`. */
  health: LiveHealth | null
  /** Null unless `state` is `finished` or `failed`, and can be null there too. */
  outcome: AgentSessionOutcome | null
  stage: AgentSessionStage
  project: string | LiveProject
  run: string
  user: string | LiveUser | null
  harness: string | null
  model: string | null
  effort: string | null
  /** Absent when the viewer may not see it, null when it is not known. */
  machine?: string | null
  /** Absent when the viewer may not see it, null when it is not known. */
  account?: string | null
  agent_counts: LiveAgentCounts
  todo_state: 'synced' | 'none' | 'unsupported'
  todo_counts: LiveTodoCounts
  /** The first todo in progress by position. */
  current_todo: { id: string; title: string } | null
  activity: { text: string; kind: AgentActivityKind; at: number } | null
  /** Null while queued. */
  started_at: number | null
  last_active_at: number | null
  ended_at: number | null
  /** Only when expanded. */
  todos?: LiveList<LiveTodo>
}
/** A session at the top. */
export interface LiveOrchestrator extends LiveSession {
  object: 'live.orchestrator'
  goal: string | LiveGoal | null
  /** At most 5, in the order of `issue_keys`. */
  issues: (string | LiveIssue)[]
  issue_keys: string[]
  /**
   * The first agents under it, in the order of the agent list; the others are
   * the rest of `agent_counts.total`. Absent from an API that does not send it.
   */
  agent_preview?: LiveAgentPreview[]
  /** Only when expanded. */
  agents?: LiveList<LiveAgent>
}
/** A session under an orchestrator, at any depth. */
export interface LiveAgent extends LiveSession {
  object: 'live.agent'
  /** The direct parent, also when the viewer cannot read it. */
  parent: string
  orchestrator: string
  issue: string | LiveIssue | null
  issue_key: string | null
  brief: string | LiveBrief | null
  role: string | null
  /**
   * Null unless `state` is `queued`. `detail` is absent when the viewer may not
   * see it.
   */
  queue: {
    reason: string | null
    detail?: string | null
    since: number
  } | null
  report: string | LiveReport | null
}
export interface LiveTodo {
  object: 'live.todo'
  id: string
  agent: string
  title: string
  status: AgentSessionTaskStatus
  done: boolean
  position: number
  started_at: number | null
  completed_at: number | null
  updated_at: number
}
/** A record that left the list. */
export interface LiveDeleted {
  object: 'live.orchestrator' | 'live.agent'
  id: string
  deleted: true
}

export interface ListLiveOrchestratorsQuery {
  scope?: LiveScope
  project?: string
  machine?: string
  harness?: string
  limit?: number
  starting_after?: string
  expand?: readonly string[]
}
/** For one orchestrator or one agent. */
export interface RetrieveLiveRecordQuery {
  expand?: readonly string[]
}
/** For the agents of one orchestrator. */
export interface ListLiveAgentsQuery {
  state?: readonly LiveState[]
  parent?: string
  limit?: number
  starting_after?: string
  expand?: readonly string[]
}
export interface ListLiveTodosQuery {
  limit?: number
  starting_after?: string
}
export interface ListLiveChangesQuery {
  since: string
  orchestrator?: string
  scope?: LiveScope
  project?: string
  machine?: string
  harness?: string
  limit?: number
}

export const LIVE_LIMITS = {
  orchestrators: { default: 10, max: 50 },
  agents: { default: 20, max: 100 },
  todos: { default: 50, max: 50 },
  changes: { default: 50, max: 100 },
  /** Records of an expanded list, and the highest limit of a request that expands one. */
  expanded: 10,
  /** Agents in `agent_preview`. */
  preview: 4,
} as const
/** Highest size of an answer, in characters of JSON data. */
export const LIVE_SIZES = {
  orchestrator: 2_000,
  agent: 1_600,
  todo: 600,
  orchestratorsOfExample: 8_000,
  agentsPage: 24_000,
} as const
export const LIVE_TEXT = {
  title: 120,
  activity: 120,
  queueDetail: 100,
  todoTitle: 300,
  reportSummary: 600,
} as const
export const LIVE_CURSOR_MAX_AGE_SECONDS = 3_600

/** Cuts at the limit, the "…" included. */
export function liveText(value: string, max: number): string {
  if (value.length <= max) return value
  const cut = value.slice(0, max - 1)
  // A high surrogate at the end has lost its other half.
  return `${cut.replace(/[\uD800-\uDBFF]$/, '')}…`
}

export const LIVE_AGENT_EXPAND = [
  'project',
  'issue',
  'brief',
  'report',
  'user',
  'todos',
] as const
export const LIVE_ORCHESTRATOR_EXPAND = [
  'project',
  'goal',
  'issues',
  'user',
  'todos',
  'agents',
  ...LIVE_AGENT_EXPAND.map((path) => `agents.data.${path}` as const),
] as const

/**
 * Reads `expand[]`. A list request writes its paths with `data.` in front, a
 * request for one record without it. A path inside `agents` also expands
 * `agents`.
 *
 * @returns The paths without the leading `data.`, or the first path, as the
 * caller wrote it, that cannot be expanded.
 */
export function parseLiveExpand(
  input: readonly string[],
  allowed: readonly string[],
  list: boolean
):
  | { paths: ReadonlySet<string>; invalid: null }
  | { paths: null; invalid: string } {
  const paths = new Set<string>()
  for (const written of input) {
    const path = !list
      ? written
      : written.startsWith('data.')
        ? written.slice('data.'.length)
        : null
    if (path === null || !allowed.includes(path))
      return { paths: null, invalid: written }
    paths.add(path)
    if (path.startsWith('agents.data.')) paths.add('agents')
  }
  return { paths, invalid: null }
}
