import {
  appendFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { MirroredSession } from '../source.js'
import { createClaudeSource } from './claude.js'

const FIXTURES = join(import.meta.dirname, '__fixtures__', 'claude')
const SESSION = '11111111-2222-3333-4444-555555555555'
const MB = 1024 * 1024

let home: string
let session: MirroredSession
let tasks: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'mirror-claude-'))
  tasks = join(home, 'tasks', SESSION)
  session = {
    executionId: 'agex_sample',
    nativeSessionId: SESSION,
    harness: 'claude-code',
    configDir: home,
    cwd: '/work/sample',
    transcriptFile: join(home, 'transcript.jsonl'),
  }
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const withTasks = () => cp(join(FIXTURES, 'tasks'), tasks, { recursive: true })

const fixture = (name: string) =>
  readFile(join(FIXTURES, `${name}.jsonl`), 'utf8')

const line = (entry: object) => `${JSON.stringify(entry)}\n`

const todoWrite = (id: string, ...todos: [string, string][]) =>
  line({
    type: 'assistant',
    timestamp: '2027-01-02T10:00:00.000Z',
    message: {
      model: 'claude-sonnet-5-6',
      stop_reason: 'tool_use',
      content: [
        {
          type: 'tool_use',
          id,
          name: 'TodoWrite',
          input: {
            todos: todos.map(([content, status]) => ({ content, status })),
          },
        },
      ],
    },
  })

const result = (id: string, failed = false) =>
  line({
    type: 'user',
    message: {
      content: [{ type: 'tool_result', tool_use_id: id, is_error: failed }],
    },
  })

/** Lines of a tool result, which are long and name no list. */
const filler = (bytes: number) =>
  line({ type: 'user', message: { content: 'x'.repeat(64 * 1024) } }).repeat(
    Math.ceil(bytes / (64 * 1024))
  )

describe('reader of Claude Code', () => {
  it('reads the task files in the order of their ids', async () => {
    await withTasks()
    const source = createClaudeSource()

    const state = await source.read(session, null)

    // Nothing but the id, title and status of a task comes out.
    expect(state.todos).toStrictEqual({
      kind: 'read',
      todos: [
        { key: '1', title: 'Read the sample plan', status: 'done' },
        { key: '2', title: 'Write the sample reader', status: 'in_progress' },
        { key: '10', title: 'Check the sample output', status: 'pending' },
      ],
    })
    expect((await source.places(session)).sort()).toEqual(
      [
        tasks,
        join(tasks, '1.json'),
        join(tasks, '2.json'),
        join(tasks, '10.json'),
        session.transcriptFile,
      ].sort()
    )
  })

  it.each([
    ['{"id":"2","subject":"Wri', 'task 2.json: cannot be parsed'],
    [
      '{"id":"2","subject":"Write","status":"paused"}',
      'task 2.json: unknown status paused',
    ],
  ])('takes no list from a folder that holds %s', async (content, reason) => {
    await withTasks()
    await writeFile(join(tasks, '2.json'), content)

    const state = await createClaudeSource().read(session, null)

    expect(state.todos).toEqual({ kind: 'unreadable', reason })
  })

  it('says absent without a folder, and empty once read tasks are gone', async () => {
    const source = createClaudeSource()
    const none = await source.read(session, null)
    expect(none.todos).toEqual({ kind: 'absent' })

    await withTasks()
    const read = await source.read(session, none)
    for (const id of ['1', '2', '10']) await unlink(join(tasks, `${id}.json`))
    const emptied = await source.read(session, read)
    expect(emptied.todos).toEqual({ kind: 'read', todos: [] })

    await rm(tasks, { recursive: true })
    const removed = await source.read(session, emptied)
    expect(removed.todos).toEqual({ kind: 'read', todos: [] })
  })

  it('takes the last TodoWrite that did not fail, however far back', async () => {
    await writeFile(
      session.transcriptFile,
      todoWrite('toolu_a', ['Old sample step', 'pending']) +
        result('toolu_a') +
        todoWrite(
          'toolu_b',
          ['Read the sample', 'completed'],
          ['Write the sample', 'in_progress']
        ) +
        result('toolu_b') +
        filler(MB)
    )
    const source = createClaudeSource()
    const first = await source.read(session, null)
    const list = {
      kind: 'read',
      todos: [
        { key: '1', title: 'Read the sample', status: 'done' },
        { key: '2', title: 'Write the sample', status: 'in_progress' },
      ],
    }
    expect(first.todos).toEqual(list)

    // A call is read before its result is written, and the result says it failed.
    await appendFile(
      session.transcriptFile,
      todoWrite('toolu_c', ['A list that was refused', 'pending'])
    )
    const called = await source.read(session, first)
    await appendFile(session.transcriptFile, result('toolu_c', true))
    const refused = await source.read(session, called)
    expect(refused.todos).toEqual(list)

    // Found although more than the tail was written after it.
    await appendFile(
      session.transcriptFile,
      todoWrite('toolu_d', ['Check the sample', 'in_progress']) + filler(MB / 2)
    )
    const next = await source.read(session, refused)
    expect(next.todos).toEqual({
      kind: 'read',
      todos: [{ key: '1', title: 'Check the sample', status: 'in_progress' }],
    })
  })

  it('reads a sub-agent from its own transcript, not the tasks of its parent', async () => {
    await withTasks()
    await writeFile(session.transcriptFile, await fixture('answer'))

    const state = await createClaudeSource().read(
      { ...session, agentId: 'a1b2c3' },
      null
    )

    expect(state.todos).toEqual({ kind: 'absent' })
    expect(state.activity).toMatchObject({ kind: 'waiting' })
  })

  it('says the last tool call, then waiting after the answer', async () => {
    await writeFile(session.transcriptFile, await fixture('tool-call'))
    const source = createClaudeSource()

    const working = await source.read(session, null)
    expect(working).toMatchObject({
      activity: {
        text: 'Editing reader.ts',
        kind: 'editing',
        at: Date.parse('2027-01-02T10:00:02.000Z') / 1000,
      },
      model: 'claude-sonnet-5-6',
      effort: 'high',
      folder: '/work/sample',
      branch: 'feature/sample',
    })

    await appendFile(session.transcriptFile, await fixture('answer'))
    const answered = await source.read(session, working)
    expect(answered.activity).toMatchObject({ kind: 'waiting' })

    // A usage limit ends the turn with an entry that the tool writes itself.
    const at = (second: number) => `2027-01-02T10:01:0${second}.000Z`
    const text = (value: string) => [{ type: 'text', text: value }]
    await appendFile(
      session.transcriptFile,
      [
        {
          type: 'user',
          timestamp: at(1),
          message: { role: 'user', content: 'Go on' },
        },
        {
          type: 'assistant',
          timestamp: at(2),
          isApiErrorMessage: true,
          message: {
            role: 'assistant',
            model: '<synthetic>',
            stop_reason: 'stop_sequence',
            content: text('Limit reached'),
          },
        },
      ]
        .map((entry) => `${JSON.stringify(entry)}\n`)
        .join('')
    )
    const limited = await source.read(session, answered)
    expect(limited).toMatchObject({
      activity: { kind: 'waiting' },
      model: 'claude-sonnet-5-6',
    })
  })

  it('reads no more than the limits from large files', async () => {
    let bytes = 0
    const source = createClaudeSource({ onRead: (size) => (bytes += size) })
    await writeFile(
      session.transcriptFile,
      todoWrite('toolu_a', ['Beyond the search', 'pending']) + filler(9 * MB)
    )

    const first = await source.read(session, null)
    expect(first.todos).toEqual({ kind: 'absent' })
    expect(bytes).toBeLessThanOrEqual(8 * MB)

    bytes = 0
    await appendFile(session.transcriptFile, filler(1))
    const next = await source.read(session, first)
    expect(bytes).toBeLessThanOrEqual(MB)

    // Three task files that together pass the limit.
    bytes = 0
    await mkdir(tasks, { recursive: true })
    for (const id of ['1', '2', '3'])
      await writeFile(
        join(tasks, `${id}.json`),
        JSON.stringify({
          id,
          subject: 'A sample task',
          description: 'x'.repeat(400 * 1024),
          status: 'pending',
        })
      )
    const large = await source.read(session, next)
    expect(large.todos).toEqual({
      kind: 'unreadable',
      reason: 'task 2.json: larger than the read limit',
    })
    expect(bytes).toBeLessThanOrEqual(MB)
  })
})
