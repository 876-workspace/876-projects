/**
 * Reads what Claude Code writes about a session: the task files of
 * `<config folder>/tasks/<session id>` and the transcript. Only titles,
 * statuses and the derived activity line come out; descriptions, prompts and
 * file contents stay on the machine.
 */
import {
  access,
  mkdir,
  open,
  readdir,
  writeFile,
  type FileHandle,
} from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import {
  normalizeTodos,
  SESSION_STATE_LIMITS,
  type ReportedTodo,
} from '@876/projects/session-states'

import { deriveToolActivity } from '../../../integration/hook-activity.js'
import { mapNativeTodos } from '../../../integration/hook-normalize.js'
import { isPlainSessionId } from '../../session-artifacts.js'
import type {
  MirroredSession,
  TodosReading,
  ToolSource,
  ToolState,
} from '../source.js'

/** The tail of a transcript that is read, and each further step of a search. */
const TAIL_BYTES = 256 * 1024
/** How far from its end a transcript is searched for `TodoWrite`. */
const SEARCH_BYTES = 8 * 1024 * 1024
/** All task files of one read. With the tail this stays within 1 MB. */
const TASK_BYTES = 768 * 1024
const HALF_WRITTEN_WAIT_MS = 100
const TASK_FILE = /^\d+\.json$/

const STATUSES = new Map<unknown, ReportedTodo['status']>([
  ['pending', 'pending'],
  ['in_progress', 'in_progress'],
  ['completed', 'done'],
])

type Activity = NonNullable<ToolState['activity']>

/** The search for `TodoWrite`: where it stopped and what it found. */
type Search = {
  /** The end of the last whole line that was searched. */
  end: number
  found: { callId: string; todos: TodosReading } | null
}

/** What one state needs from the reads before it. */
type Memory = {
  /** Task files were read once, so a folder emptied later is an empty list. */
  readTasks: boolean
  search: Search
}

type Seen = Pick<ToolState, 'model' | 'effort' | 'folder' | 'branch'> & {
  activity?: Activity
}

type OnRead = (bytes: number) => void

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined
const blocks = (content: unknown): Record<string, unknown>[] =>
  Array.isArray(content) ? content.map(record) : []

function parse(line: string): Record<string, unknown> | null {
  try {
    return record(JSON.parse(line))
  } catch {
    return null
  }
}

const errorCode = (error: unknown): string =>
  text(record(error).code) ?? 'read failed'

const unreadable = (reason: string): TodosReading => ({
  kind: 'unreadable',
  reason,
})

const unknownStatus = (status: unknown): string =>
  `unknown status ${String(status).slice(0, 40)}`

async function readAt(
  handle: FileHandle,
  position: number,
  length: number,
  onRead: OnRead
): Promise<Buffer> {
  const buffer = Buffer.alloc(length)
  let filled = 0
  while (filled < length) {
    const { bytesRead } = await handle.read(
      buffer,
      filled,
      length - filled,
      position + filled
    )
    if (bytesRead === 0) break
    filled += bytesRead
    onRead(bytesRead)
  }
  return buffer.subarray(0, filled)
}

const tasksFolder = (session: MirroredSession): string =>
  join(session.configDir, 'tasks', session.nativeSessionId)

const taskNumber = (file: string): number => Number.parseInt(file, 10)

/**
 * One task file, or why it cannot be read. `gone` is a task deleted since the
 * folder was listed.
 */
async function readTask(
  path: string,
  budget: { left: number },
  onRead: OnRead
): Promise<{ todo: ReportedTodo } | { reason: string } | { gone: true }> {
  for (let attempt = 1; ; attempt++) {
    let content: string
    try {
      const handle = await open(path, 'r')
      try {
        const { size } = await handle.stat()
        if (size > budget.left) return { reason: 'larger than the read limit' }
        const data = await readAt(handle, 0, size, onRead)
        budget.left -= data.length
        content = data.toString('utf8')
      } finally {
        await handle.close()
      }
    } catch (error) {
      const code = errorCode(error)
      return code === 'ENOENT' ? { gone: true } : { reason: code }
    }

    let value: unknown
    try {
      value = JSON.parse(content)
    } catch {
      // Most likely caught while it was written.
      if (attempt > 1) return { reason: 'cannot be parsed' }
      await delay(HALF_WRITTEN_WAIT_MS)
      continue
    }
    const { id, subject, status } = record(value)
    if (typeof id !== 'string' || typeof subject !== 'string')
      return { reason: 'without an id or a subject' }
    const mapped = STATUSES.get(status)
    if (!mapped) return { reason: unknownStatus(status) }
    return { todo: { key: id, title: subject, status: mapped } }
  }
}

/** The list of the task tools; null when no folder or no task file is there. */
async function readTaskList(
  folder: string,
  onRead: OnRead
): Promise<TodosReading | null> {
  let names: string[]
  try {
    names = await readdir(folder)
  } catch (error) {
    const code = errorCode(error)
    return code === 'ENOENT' ? null : unreadable(`task folder: ${code}`)
  }
  const files = names
    .filter((name) => TASK_FILE.test(name))
    .sort((a, b) => taskNumber(a) - taskNumber(b))
  if (files.length > SESSION_STATE_LIMITS.todos)
    return unreadable(`more than ${SESSION_STATE_LIMITS.todos} tasks`)

  const budget = { left: TASK_BYTES }
  const todos: ReportedTodo[] = []
  for (const file of files) {
    const task = await readTask(join(folder, file), budget, onRead)
    if ('gone' in task) continue
    if ('reason' in task) return unreadable(`task ${file}: ${task.reason}`)
    todos.push(task.todo)
  }
  return todos.length ? { kind: 'read', todos: normalizeTodos(todos) } : null
}

/** A list sent whole by `TodoWrite`, which gives its entries no id. */
function todoWriteList(input: unknown): TodosReading {
  const list = record(input).todos
  if (!Array.isArray(list)) return unreadable('TodoWrite without a list')
  if (list.length > SESSION_STATE_LIMITS.todos)
    return unreadable(`more than ${SESSION_STATE_LIMITS.todos} entries`)

  const todos: ReportedTodo[] = []
  for (const [index, raw] of list.entries()) {
    const { content, status } = record(raw)
    if (!STATUSES.has(status)) return unreadable(unknownStatus(status))
    const mapped = mapNativeTodos('TodoWrite', { todos: [raw] })?.[0]
    if (!mapped) continue
    todos.push({
      key: String(index + 1),
      // The mapped title is already cut, possibly inside a pair.
      title: text(content) ?? mapped.title,
      status: mapped.status,
    })
  }
  return { kind: 'read', todos: normalizeTodos(todos) }
}

/**
 * What an entry says the session does. `calledLater` is true when a tool was
 * called after it, so an answer in it did not end the work.
 */
function activityOf(
  entry: Record<string, unknown>,
  calledLater: boolean
): { text: string; kind: Activity['kind'] } | 'call' | null {
  const message = record(entry.message)
  const content = blocks(message.content)
  const turnEnded = calledLater
    ? { text: 'Thinking', kind: 'thinking' as const }
    : { text: 'Waiting for the next prompt', kind: 'waiting' as const }

  if (entry.type === 'assistant') {
    // Written by the tool itself, for example at a usage limit: the turn is over.
    if (message.model === '<synthetic>') return turnEnded
    const calls = content.filter((block) => block.type === 'tool_use')
    for (const call of calls.reverse()) {
      const derived = deriveToolActivity(String(call.name), call.input)
      if (derived) return derived
    }
    if (calls.length) return 'call'
    return message.stop_reason === 'end_turn' &&
      content.some((block) => block.type === 'text')
      ? turnEnded
      : null
  }

  // Lines the tool writes itself are not a prompt of anyone.
  if (entry.type !== 'user' || entry.isMeta || entry.isCompactSummary)
    return null
  if (content.some((block) => block.type === 'tool_result')) return null
  const prompt =
    text(message.content) ??
    content.map((block) => text(block.text) ?? '').join('')
  if (prompt.startsWith('[Request interrupted')) return turnEnded
  return prompt && !prompt.startsWith('<')
    ? { text: 'Thinking', kind: 'thinking' }
    : null
}

/**
 * The lines of a file from its end, a step at a time and in the order of the
 * file, down to `floor`. The first step is always the tail.
 */
async function* stepsFromEnd(
  handle: FileHandle,
  size: number,
  floor: number,
  floorStartsLine: boolean,
  onRead: OnRead
): AsyncGenerator<Buffer> {
  let end = size
  let start = Math.max(0, size - TAIL_BYTES)
  // The part of a line whose beginning is in the step before.
  let rest: Buffer = Buffer.alloc(0)
  for (;;) {
    const data = Buffer.concat([
      await readAt(handle, start, end - start, onRead),
      rest,
    ])
    const whole = start === 0 || (start === floor && floorStartsLine)
    const newline = whole ? -1 : data.indexOf(10)
    if (whole) yield data
    else if (newline >= 0) yield data.subarray(newline + 1)
    rest = newline >= 0 ? data.subarray(0, newline) : data
    if (start <= floor) return
    end = start
    start = Math.max(floor, end - TAIL_BYTES)
  }
}

/**
 * The state at the end of the transcript and, when `search` is given, the last
 * `TodoWrite` that did not fail. `restart` asks for the search from the start,
 * because what it remembered no longer holds.
 */
async function readTranscript(
  session: MirroredSession,
  search: Search | null,
  onRead: OnRead
): Promise<{ seen: Seen; search: Search | null; restart: boolean }> {
  const handle = await open(session.transcriptFile, 'r')
  try {
    const { size, mtimeMs } = await handle.stat()
    // A shorter file is another file.
    const restart = search !== null && size < search.end
    if (restart) return { seen: {}, search, restart }

    const floor = search
      ? Math.max(search.end, size - SEARCH_BYTES, 0)
      : Math.max(size - TAIL_BYTES, 0)
    const floorStartsLine = floor === 0 || floor === search?.end

    const seen: Seen = {}
    const failed = new Set<unknown>()
    let found: Search['found'] = null
    let searchedTo = search?.end ?? 0
    let calledLater = false
    let tail = true

    for await (const step of stepsFromEnd(
      handle,
      size,
      floor,
      floorStartsLine,
      onRead
    )) {
      const newline = step.lastIndexOf(10)
      if (tail && newline >= 0) searchedTo = size - (step.length - newline - 1)

      const lines = step.toString('utf8').split('\n')
      for (let index = lines.length - 1; index >= 0; index--) {
        const line = lines[index]!
        const forSearch =
          search !== null &&
          !found &&
          (line.includes('"TodoWrite"') || line.includes('"is_error":true'))
        const forState = tail && !(seen.activity && seen.model)
        if (!forSearch && !forState) continue
        const entry = parse(line)
        if (!entry) continue
        // A sub-agent's line in its parent's file says nothing about the parent.
        if (!session.agentId && entry.isSidechain === true) continue
        const message = record(entry.message)

        if (forState) {
          seen.folder ??= text(entry.cwd)
          seen.branch ??= text(entry.gitBranch)
          const model = text(message.model)
          if (!seen.model && model && model !== '<synthetic>') {
            seen.model = model
            seen.effort = text(entry.effort)
          }
          if (!seen.activity) {
            const activity = activityOf(entry, calledLater)
            if (activity === 'call') calledLater = true
            else if (activity) {
              const at = Date.parse(String(entry.timestamp))
              seen.activity = {
                ...activity,
                at: Math.floor((Number.isNaN(at) ? mtimeMs : at) / 1000),
              }
            }
          }
        }

        if (!forSearch) continue
        for (const block of blocks(message.content).reverse()) {
          if (block.type === 'tool_result' && block.is_error === true)
            failed.add(block.tool_use_id)
          if (
            !found &&
            entry.type === 'assistant' &&
            block.type === 'tool_use' &&
            block.name === 'TodoWrite' &&
            !failed.has(block.id)
          )
            found = {
              callId: String(block.id),
              todos: todoWriteList(block.input),
            }
        }
      }
      tail = false
      if (!search || found) break
    }

    return {
      seen,
      search: search && { end: searchedTo, found: found ?? search.found },
      // The result of a remembered call can arrive after it was read.
      restart: !found && !!search?.found && failed.has(search.found.callId),
    }
  } finally {
    await handle.close()
  }
}

export type ClaudeSourceOptions = {
  /** Told the size of every read, to measure the limits. */
  onRead?: OnRead
  /**
   * Where it is kept that tasks were read for a session, so that a folder that
   * is emptied still reads as an empty list after a restart of the service.
   */
  memoryDir?: string
  /** False reads that memory and never writes it, for a check that only reads. */
  keepMemory?: boolean
}

export function createClaudeSource(
  options: ClaudeSourceOptions = {}
): ToolSource {
  const onRead = options.onRead ?? (() => {})
  // Kept beside the state it belongs to, and freed with it.
  const memories = new WeakMap<ToolState, Memory>()
  const newSearch = (): Search => ({ end: 0, found: null })
  const memoryFile = (session: MirroredSession): string | null =>
    options.memoryDir &&
    !session.agentId &&
    isPlainSessionId(session.nativeSessionId)
      ? join(options.memoryDir, `${session.nativeSessionId}.json`)
      : null
  const keptReadTasks = async (session: MirroredSession) => {
    const file = memoryFile(session)
    return file
      ? access(file).then(
          () => true,
          () => false
        )
      : false
  }
  /** A memory that cannot be kept only costs the empty list after a restart. */
  const keepReadTasks = async (session: MirroredSession) => {
    const file = memoryFile(session)
    if (!file || options.keepMemory === false) return
    await mkdir(options.memoryDir!, { recursive: true, mode: 0o700 })
      .then(() => writeFile(file, '{"readTasks":true}\n', { mode: 0o600 }))
      .catch(() => {})
  }

  return {
    harness: 'claude-code',

    async places(session) {
      if (session.agentId) return [session.transcriptFile]
      const folder = tasksFolder(session)
      const names = await readdir(folder).catch(() => [])
      return [
        folder,
        ...names
          .filter((name) => TASK_FILE.test(name))
          .map((name) => join(folder, name)),
        session.transcriptFile,
      ]
    },

    async read(session, before) {
      const memory: Memory = (before && memories.get(before)) ?? {
        readTasks: await keptReadTasks(session),
        search: newSearch(),
      }
      const tasks = session.agentId
        ? null
        : await readTaskList(tasksFolder(session), onRead)
      const readTasks = memory.readTasks || tasks?.kind === 'read'
      if (readTasks && !memory.readTasks) await keepReadTasks(session)
      let search = memory.search
      const wanted = !tasks && !readTasks

      let seen: Seen = {}
      let failure: TodosReading | null = null
      try {
        let result = await readTranscript(
          session,
          wanted ? search : null,
          onRead
        )
        if (result.restart)
          result = await readTranscript(session, newSearch(), onRead)
        seen = result.seen
        search = result.search ?? search
      } catch (error) {
        const code = errorCode(error)
        if (code !== 'ENOENT') failure = unreadable(`transcript: ${code}`)
        else search = newSearch()
      }

      const todos: TodosReading =
        tasks ??
        (readTasks
          ? { kind: 'read', todos: [] }
          : (failure ?? search.found?.todos ?? { kind: 'absent' }))

      const state: ToolState = {
        todos,
        activity: seen.activity ?? before?.activity ?? null,
        model: seen.model ?? before?.model,
        // The effort belongs to the entry that named the model.
        effort: seen.model ? seen.effort : before?.effort,
        folder: seen.folder ?? before?.folder,
        branch: seen.branch ?? before?.branch,
      }
      memories.set(state, { readTasks, search })
      return state
    },
  }
}
