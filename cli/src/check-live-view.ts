/**
 * `eight76 check live-view`: reads each running session of this machine from
 * the record of its tool and from the live view, and prints where the two
 * differ. It only reads: it uses nothing the agent service remembers.
 */
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'

import {
  LIVE_TEXT,
  liveText,
  type LiveAgent,
  type LiveOrchestrator,
  type LiveTodo,
  type ProjectsClient,
} from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'
import { redactSecretShapes } from '@876/projects/secret-shapes'
import {
  normalizeTodos,
  SESSION_STATE_OLD_AFTER_MS,
  type ReportedTodo,
} from '@876/projects/session-states'

import { resolveDelegationApi } from './daemon/delegations.js'
import { Journal } from './daemon/journal.js'
import {
  createSessionList,
  listWithoutSource,
  type SessionToMirror,
  type SessionWithoutSource,
} from './daemon/mirror/sessions.js'
import type { ToolSource } from './daemon/mirror/source.js'
import { createClaudeSource } from './daemon/mirror/sources/claude.js'
import { answeredAndRested, scanForEnds } from './daemon/mirror/subagent-end.js'
import type { Entry } from './daemon/state.js'
import type { HostEnvironment } from './env.js'

export const CHECK_LIVE_VIEW_USAGE =
  'Usage: eight76 check live-view [--json] [--session <id>]'

/** How long until a difference is looked at again before it counts. */
const LOOK_AGAIN_MS = 15_000
const REQUEST_MS = 10_000
const CLOSED_ISSUE = new Set(['done', 'canceled'])
const HARNESS_NAMES: Record<string, string> = {
  'claude-code': 'Claude Code',
  claude: 'Claude Code',
}

/** What the record of the tool says about one session. */
export type ToolSide = {
  session: string
  harness: string
  subagent: boolean
  /** Null when nothing says whether it still runs. */
  running: boolean | null
  /** In the form 876 holds them; null when the tool keeps no readable list. */
  todos: ReportedTodo[] | null
  /** When the tool last wrote the list, in Unix seconds. */
  todosAt: number | null
  /** Unix seconds. */
  activityAt: number | null
  model: string | null
  /** Why part of the record could not be read. */
  unreadable?: string
}

/** What a viewer of the live view gets about one session. */
export type LiveSide = {
  /** False for a card of its own. */
  agent: boolean
  state: string
  model: string | null
  /** Unix seconds. */
  activityAt: number | null
  total: number
  done: number
  /** In their order; fewer than `total` when only a part was read. */
  todos: { title: string; status: string }[]
  currentTodo: string | null
  /** The Issues the card names. */
  issues: { key: string; status: string }[]
}

export type Difference = {
  session: string
  harness: string
  field: 'state' | 'sub-agents' | 'to-dos' | 'activity' | 'model' | 'issue'
  tool: string
  live: string
  /** Unix seconds. */
  since: number | null
}

export type LiveViewResult = {
  compared: number
  differences: Difference[]
  notCompared: SessionWithoutSource[]
  failed: { session: string; reason: string }[]
}

/** The list as the server stores it: secrets removed and titles cut. */
export const asStored = (todos: readonly ReportedTodo[]): ReportedTodo[] =>
  normalizeTodos(todos).map((todo) => ({
    ...todo,
    title: liveText(redactSecretShapes(todo.title), LIVE_TEXT.todoTitle),
  }))

const plainModel = (model: string) =>
  model
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, '')
    .replace(/-\d{8}$/, '')

const age = (seconds: number) =>
  seconds < 60
    ? `${Math.max(0, Math.round(seconds))}s ago`
    : seconds < 3600
      ? `${Math.floor(seconds / 60)}m ago`
      : `${Math.floor(seconds / 3600)}h ago`

const listSize = (total: number, inProgress: number) =>
  inProgress ? `${total} (${inProgress} in progress)` : `${total}`

/** How the two lists differ, or null. */
function todoDifference(
  todos: readonly ReportedTodo[],
  live: LiveSide
): { tool: string; live: string } | null {
  const complete = live.todos.length >= live.total
  // A finished list that the tool cleared is kept until it writes a new one.
  if (
    !todos.length &&
    (complete
      ? live.todos.every((todo) => ['done', 'skipped'].includes(todo.status))
      : live.done === live.total)
  )
    return null
  const running = todos.filter((todo) => todo.status === 'in_progress')
  const done = todos.filter((todo) => todo.status === 'done').length
  const entry = live.todos.findIndex(
    (todo, index) =>
      todos[index]?.title !== todo.title || todos[index].status !== todo.status
  )
  // Of a list read in part, the current entry also speaks for the rest.
  const current =
    complete ||
    (live.currentTodo === null
      ? !running.length
      : running.some(
          (todo) => liveText(todo.title, LIVE_TEXT.title) === live.currentTodo
        ))
  if (todos.length === live.total && done === live.done && entry < 0 && current)
    return null
  const liveRunning = live.todos.filter(
    (todo) => todo.status === 'in_progress'
  ).length
  return {
    tool: listSize(todos.length, running.length),
    live:
      todos.length !== live.total
        ? listSize(live.total, liveRunning)
        : `${listSize(live.total, liveRunning)}, ${
            entry < 0 ? 'other states' : `differs at entry ${entry + 1}`
          }`,
  }
}

/** `live` is null when the live view has no record of the session. */
export function compareSession(
  tool: ToolSide,
  live: LiveSide | null,
  /** In milliseconds. */
  now: number
): Difference[] {
  const found: Difference[] = []
  const differ = (
    field: Difference['field'],
    values: { tool: string; live: string },
    since: number | null = null
  ) =>
    found.push({
      session: tool.session,
      harness: tool.harness,
      field,
      ...values,
      since,
    })
  const presence = tool.subagent ? 'sub-agents' : 'state'

  if (tool.running === false) {
    if (live?.state === 'running')
      differ(presence, { tool: 'ended', live: 'running' })
    return found
  }
  // A sub-agent belongs under its parent, not on a card of its own.
  if (!live || live.state !== 'running' || (tool.subagent && !live.agent)) {
    if (tool.running)
      differ(presence, {
        tool: 'running',
        live: !live
          ? 'not in the live view'
          : live.state === 'running'
            ? 'not under its parent'
            : live.state,
      })
    return found
  }

  const todos = tool.todos && todoDifference(tool.todos, live)
  if (todos) differ('to-dos', todos, tool.todosAt)

  const young = (at: number) => now - at * 1000 < SESSION_STATE_OLD_AFTER_MS
  if (
    tool.activityAt !== null &&
    young(tool.activityAt) &&
    (live.activityAt === null || !young(live.activityAt))
  )
    differ(
      'activity',
      {
        tool: age(now / 1000 - tool.activityAt),
        live:
          live.activityAt === null ? 'none' : age(now / 1000 - live.activityAt),
      },
      live.activityAt ?? tool.activityAt
    )

  if (
    tool.model &&
    (!live.model || plainModel(live.model) !== plainModel(tool.model))
  )
    differ('model', { tool: tool.model, live: live.model ?? 'none' })

  const closed = live.issues.filter((issue) => CLOSED_ISSUE.has(issue.status))
  if (closed.length)
    differ('issue', {
      tool: 'running',
      live: closed.map((issue) => `${issue.key} ${issue.status}`).join(', '),
    })
  return found
}

const clock = (at: number, now: number) => {
  const then = new Date(at * 1000)
  const time = then.toTimeString().slice(0, 5)
  return then.toDateString() === new Date(now).toDateString()
    ? time
    : `${then.getDate()} ${then.toLocaleString('en-GB', { month: 'short' })} ${time}`
}

export function formatDifference(
  difference: Difference,
  now = Date.now()
): string {
  const { session, harness, field, tool, live, since } = difference
  return [
    session,
    HARNESS_NAMES[harness] ?? harness,
    field.padEnd(8),
    `tool ${tool}`,
    `876 ${live}`,
    ...(since === null ? [] : [`since ${clock(since, now)}`]),
  ].join('  ')
}

const modified = (path: string): number | null => {
  try {
    return Math.floor(statSync(path).mtimeMs / 1000)
  } catch {
    return null
  }
}

/**
 * Whether the transcript of the parent says that a sub-agent is over. `read`
 * keeps how far each was searched, so a run only reads what was added.
 */
async function parentSaysEnded(
  session: SessionToMirror,
  read: Map<string, { offset: number; ended: boolean }>
): Promise<boolean> {
  const { agentId, parent } = session
  if (!agentId || !parent) return false
  const key = `${parent.transcriptFile}|${agentId}`
  const held = read.get(key) ?? { offset: 0, ended: false }
  read.set(key, held)
  while (!held.ended) {
    const scan = await scanForEnds(parent.transcriptFile, held.offset, [
      { agentId, toolUseId: parent.toolUseId },
    ])
    held.ended = scan.ends.has(agentId)
    if (scan.offset <= held.offset) break
    held.offset = scan.offset
  }
  return held.ended
}

export type ToolReaderOptions = {
  homeDir: string
  /** The journal entries of the engine. */
  entries: () => Iterable<Entry>
  now?: () => number
}

/** Reads every running session of this machine from the record of its tool. */
export function createToolReader(options: ToolReaderOptions) {
  const now = options.now ?? Date.now
  const source: ToolSource = createClaudeSource({
    memoryDir: join(options.homeDir, '.876', 'mirror'),
    keepMemory: false,
  })
  const list = createSessionList(options)
  const searched = new Map<string, { offset: number; ended: boolean }>()

  async function side(session: SessionToMirror): Promise<ToolSide> {
    const base = {
      session: session.executionId,
      harness: session.harness,
      subagent: Boolean(session.agentId),
    }
    try {
      const state = await source.read(session, null)
      const written = (await source.places(session))
        .filter((place) => place !== session.transcriptFile)
        .flatMap((place) => modified(place) ?? [])
      let running: boolean | null = true
      if (session.agentId) {
        const ended =
          (await parentSaysEnded(session, searched)) ||
          answeredAndRested(session.transcriptFile, state.activity?.kind, now())
        const at = modified(session.transcriptFile)
        // A sub-agent that is long quiet may have ended without a word.
        running = ended
          ? false
          : at !== null && now() - at * 1000 < SESSION_STATE_OLD_AFTER_MS
            ? true
            : null
      }
      return {
        ...base,
        running,
        todos: state.todos.kind === 'read' ? asStored(state.todos.todos) : null,
        todosAt: written.length ? Math.max(...written) : null,
        activityAt: state.activity?.at ?? null,
        model: state.model ?? null,
        ...(state.todos.kind === 'unreadable'
          ? { unreadable: state.todos.reason }
          : {}),
      }
    } catch (error) {
      return {
        ...base,
        running: null,
        todos: null,
        todosAt: null,
        activityAt: null,
        model: null,
        unreadable: error instanceof Error ? error.message : String(error),
      }
    }
  }

  return async function read(only?: string) {
    const wanted = <T extends { executionId: string }>(all: T[]) =>
      only ? all.filter((item) => item.executionId === only) : all
    const tools: ToolSide[] = []
    for (const session of wanted(await list())) tools.push(await side(session))
    return {
      tools,
      notCompared: wanted(await listWithoutSource(options)),
    }
  }
}

/** A live record as it is compared, with the entries that were read of it. */
export function liveSide(
  record: LiveOrchestrator | LiveAgent,
  todos: readonly LiveTodo[]
): LiveSide {
  const issues =
    record.object === 'live.orchestrator' ? record.issues : [record.issue]
  return {
    agent: record.object === 'live.agent',
    state: record.state,
    model: record.model,
    activityAt: record.activity?.at ?? null,
    total: record.todo_counts.total,
    done: record.todo_counts.done,
    todos: todos.map(({ title, status }) => ({ title, status })),
    currentTodo: record.current_todo?.title ?? null,
    issues: issues.flatMap((issue) =>
      issue && typeof issue !== 'string'
        ? [{ key: issue.key, status: issue.status }]
        : []
    ),
  }
}

export type LiveApi = {
  organizationId: string
  projects: { live: ProjectsClient['live'] }
}

const options = () => ({ signal: AbortSignal.timeout(REQUEST_MS) })

/** One session with its whole list; null when the live view has none. */
export async function readLiveRecord(
  api: LiveApi,
  id: string
): Promise<LiveSide | null> {
  const { organizationId } = api
  const { live } = api.projects
  let result: {
    data: LiveOrchestrator | LiveAgent | null
    error: { code: string; message: string } | null
  } = await live.orchestrators.retrieve(
    organizationId,
    id,
    { expand: ['issues'] },
    options()
  )
  if (result.error?.code === 'live/not-found')
    result = await live.agents.retrieve(
      organizationId,
      id,
      { expand: ['issue'] },
      options()
    )
  if (result.error?.code === 'live/not-found') return null
  if (result.error || !result.data)
    throw new Error(result.error?.message ?? 'no data')

  const todos: LiveTodo[] = []
  let more = result.data.todo_counts.total > 0
  while (more) {
    const page = await live.agents.todos(
      organizationId,
      id,
      {
        limit: 50,
        ...(todos.length ? { starting_after: todos.at(-1)!.id } : {}),
      },
      options()
    )
    if (page.error || !page.data)
      throw new Error(page.error?.message ?? 'no data')
    todos.push(...page.data.data)
    more = page.data.has_more && page.data.data.length > 0
  }
  return liveSide(result.data, todos)
}

export type CheckDeps = {
  api?: LiveApi | null
  now?: () => number
  sleep?: (ms: number) => Promise<unknown>
  /** For a test; else the running sessions of this machine. */
  read?: (
    only?: string
  ) => Promise<{ tools: ToolSide[]; notCompared: SessionWithoutSource[] }>
  live?: (id: string) => Promise<LiveSide | null>
}

/** Reads both sides, and once more after a wait where they differ. */
export async function checkLiveView(
  deps: Required<Pick<CheckDeps, 'read' | 'live' | 'now' | 'sleep'>>,
  only?: string
): Promise<LiveViewResult> {
  const failed = new Map<string, string>()
  const compare = async (tool: ToolSide): Promise<Difference[]> => {
    if (tool.unreadable) failed.set(tool.session, tool.unreadable)
    try {
      return compareSession(tool, await deps.live(tool.session), deps.now())
    } catch (error) {
      failed.set(
        tool.session,
        `live view: ${error instanceof Error ? error.message : String(error)}`
      )
      return []
    }
  }
  const { tools, notCompared } = await deps.read(only)
  const first: Difference[] = []
  for (const tool of tools) first.push(...(await compare(tool)))

  const differences: Difference[] = []
  if (first.length) {
    await deps.sleep(LOOK_AGAIN_MS)
    const key = (item: Difference) => `${item.session}|${item.field}`
    const before = new Set(first.map(key))
    const sessions = new Set(first.map((item) => item.session))
    for (const tool of (await deps.read(only)).tools)
      if (sessions.has(tool.session))
        differences.push(
          ...(await compare(tool)).filter((item) => before.has(key(item)))
        )
  }
  return {
    compared: tools.filter((tool) => !failed.has(tool.session)).length,
    differences,
    notCompared,
    failed: [...failed].map(([session, reason]) => ({ session, reason })),
  }
}

export const exitCode = (result: LiveViewResult): 0 | 1 | 2 =>
  result.differences.length ? 1 : result.failed.length ? 2 : 0

function formatResult(result: LiveViewResult, now: number): string[] {
  return [
    ...result.differences.map((item) => formatDifference(item, now)),
    ...result.notCompared.map(
      ({ executionId, harness }) =>
        `${executionId}  ${HARNESS_NAMES[harness] ?? harness}  not compared`
    ),
    ...result.failed.map(
      ({ session, reason }) => `${session}  could not compare: ${reason}`
    ),
    `${result.differences.length || 'No'} difference${
      result.differences.length === 1 ? '' : 's'
    }, ${result.compared} session${result.compared === 1 ? '' : 's'} compared.`,
  ]
}

export async function commandCheckLiveView(
  env: HostEnvironment,
  out: { log(message: string): void },
  args: string[],
  deps: CheckDeps = {}
): Promise<number> {
  let values: { json?: boolean; session?: string }
  try {
    values = parseArgs({
      args,
      options: { json: { type: 'boolean' }, session: { type: 'string' } },
    }).values
  } catch {
    out.log(CHECK_LIVE_VIEW_USAGE)
    return 2
  }
  const now = deps.now ?? Date.now
  try {
    const api =
      deps.api !== undefined || deps.live
        ? (deps.api ?? null)
        : await resolveDelegationApi(env.homeDir)
    const live = deps.live ?? (api && ((id: string) => readLiveRecord(api, id)))
    if (!live) {
      out.log('No credentials: run eight76 login or connect first.')
      return 2
    }
    let read = deps.read
    if (!read) {
      const state = await new Journal(
        daemonPaths(env.homeDir, process.env)
      ).load()
      read = createToolReader({
        homeDir: env.homeDir,
        entries: () => Object.values(state.entries),
        now,
      })
    }
    const result = await checkLiveView(
      { read, live, now, sleep: deps.sleep ?? delay },
      values.session
    )
    if (
      values.session &&
      !result.compared &&
      !result.failed.length &&
      !result.notCompared.length
    ) {
      out.log(`No running session ${values.session} on this machine.`)
      return 2
    }
    if (values.json) out.log(JSON.stringify(result, null, 2))
    else for (const line of formatResult(result, now())) out.log(line)
    return exitCode(result)
  } catch (error) {
    out.log(
      `Could not compare: ${error instanceof Error ? error.message : String(error)}`
    )
    return 2
  }
}
