/**
 * The comparison on made-up states: each kind of difference next to the equal
 * pair, the three exit codes, and what the regular run reports.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  asStored,
  commandCheckLiveView,
  compareSession,
  formatDifference,
  type CheckDeps,
  type LiveSide,
  type ToolSide,
} from './check-live-view.js'
import { createLiveViewRun } from './daemon/mirror/live-view-run.js'
import type { HostEnvironment } from './env.js'

const NOW = 1_800_000_000_000
const SECONDS = NOW / 1000

const tool = (over: Partial<ToolSide> = {}): ToolSide => ({
  session: 'agex_1',
  harness: 'claude-code',
  subagent: false,
  running: true,
  todos: [
    { key: '1', title: 'Read', status: 'done' },
    { key: '2', title: 'Write', status: 'in_progress' },
  ],
  todosAt: SECONDS - 600,
  activityAt: SECONDS - 20,
  model: 'claude-sonnet-5-6-20270101',
  ...over,
})

const live = (over: Partial<LiveSide> = {}): LiveSide => ({
  agent: false,
  state: 'running',
  model: 'claude-sonnet-5-6',
  activityAt: SECONDS - 30,
  total: 2,
  done: 1,
  todos: [
    { title: 'Read', status: 'done' },
    { title: 'Write', status: 'in_progress' },
  ],
  currentTodo: 'Write',
  issues: [{ key: 'PROJ-1', status: 'in-progress' }],
  ...over,
})

const fields = (a: ToolSide, b: LiveSide | null) =>
  compareSession(a, b, NOW).map((item) => item.field)

describe('comparison of a session', () => {
  it('finds nothing where 876 holds what the tool holds', () => {
    expect(fields(tool(), live())).toEqual([])
  })

  it.each([
    ['a missing entry', { total: 1, done: 1, todos: [live().todos[0]!] }],
    [
      'another title',
      { todos: [live().todos[0]!, { title: 'Wrote', status: 'in_progress' }] },
    ],
    [
      'another status',
      {
        done: 2,
        todos: [live().todos[0]!, { title: 'Write', status: 'done' }],
      },
    ],
    ['another order', { todos: [...live().todos].reverse() }],
  ])('finds %s in the to-dos', (_name, over) => {
    expect(fields(tool(), live(over))).toEqual(['to-dos'])
  })

  it('prints both sizes of a list and since when', () => {
    const [difference] = compareSession(
      tool(),
      live({ total: 1, todos: [live().todos[0]!] }),
      NOW
    )
    const since = new Date((SECONDS - 600) * 1000).toTimeString().slice(0, 5)
    expect(formatDifference(difference!, NOW)).toBe(
      `agex_1  Claude Code  to-dos    tool 2 (1 in progress)  876 1  since ${since}`
    )
  })

  it('compares a list read in part by its counts and current entry', () => {
    const part = { todos: [live().todos[0]!] }
    expect(fields(tool(), live(part))).toEqual([])
    expect(fields(tool(), live({ ...part, done: 2 }))).toEqual(['to-dos'])
    expect(fields(tool(), live({ ...part, currentTodo: 'Test' }))).toEqual([
      'to-dos',
    ])
  })

  it('takes a finished list that the tool cleared as equal', () => {
    const cleared = tool({ todos: [] })
    const finished = live({
      total: 1,
      done: 1,
      todos: [{ title: 'Read', status: 'done' }],
      currentTodo: null,
    })
    expect(fields(cleared, finished)).toEqual([])
    expect(fields(cleared, live())).toEqual(['to-dos'])
  })

  it('leaves a list alone that the tool does not keep', () => {
    expect(fields(tool({ todos: null }), live())).toEqual([])
  })

  it('cuts titles and removes secrets as the server does', () => {
    const [stored] = asStored([
      {
        key: '1',
        title: `Use sk_${'a1B2'.repeat(8)} ${'x'.repeat(400)}`,
        status: 'pending',
      },
    ])
    expect(stored!.title).toMatch(/^Use \[redacted\] x+/)
    expect(stored!.title.length).toBeLessThanOrEqual(300)
  })

  it('finds an activity line that stayed behind, only while the tool works', () => {
    const old = live({ activityAt: SECONDS - 16 * 3600 })
    expect(fields(tool(), old)).toEqual(['activity'])
    expect(fields(tool(), live({ activityAt: null }))).toEqual(['activity'])
    expect(fields(tool({ activityAt: SECONDS - 300 }), old)).toEqual([])
  })

  it('finds another model, not a date or a context size on the same one', () => {
    expect(fields(tool(), live({ model: 'claude-opus-4-8' }))).toEqual([
      'model',
    ])
    expect(fields(tool(), live({ model: null }))).toEqual(['model'])
    expect(fields(tool(), live({ model: 'claude-sonnet-5-6[1m]' }))).toEqual([])
  })

  it('finds a session that only one side says is running', () => {
    expect(fields(tool(), live({ state: 'finished' }))).toEqual(['state'])
    expect(fields(tool(), null)).toEqual(['state'])
    expect(fields(tool({ running: false }), live())).toEqual(['state'])
    expect(
      fields(tool({ running: false }), live({ state: 'finished' }))
    ).toEqual([])
  })

  it('finds a sub-agent that 876 does not show under its parent', () => {
    const child = tool({ subagent: true })
    expect(fields(child, live({ agent: true }))).toEqual([])
    expect(fields(child, null)).toEqual(['sub-agents'])
    expect(fields(child, live({ agent: false }))).toEqual(['sub-agents'])
    expect(fields({ ...child, running: false }, live())).toEqual(['sub-agents'])
    // Long quiet: it may be over, so its absence says nothing.
    expect(fields({ ...child, running: null }, null)).toEqual([])
  })

  it('finds a closed Issue on the card', () => {
    const closed = live({ issues: [{ key: 'PROJ-1', status: 'done' }] })
    expect(fields(tool(), closed)).toEqual(['issue'])
  })
})

describe('eight76 check live-view', () => {
  async function check(deps: CheckDeps, args: string[] = []) {
    const lines: string[] = []
    const waits: number[] = []
    const code = await commandCheckLiveView(
      { homeDir: '/nonexistent' } as HostEnvironment,
      { log: (line) => lines.push(line) },
      args,
      {
        now: () => NOW,
        sleep: async (ms) => void waits.push(ms),
        ...deps,
      }
    )
    return { code, waits, text: lines.join('\n') }
  }
  const read: CheckDeps['read'] = async () => ({
    tools: [tool()],
    notCompared: [{ executionId: 'agex_2', harness: 'codex' }],
  })

  it('exits with 0, and lists a tool without a reader without counting it', async () => {
    const result = await check({ read, live: async () => live() })

    expect(result).toMatchObject({ code: 0, waits: [] })
    expect(result.text).toContain('agex_2  codex  not compared')
    expect(result.text).toContain('No differences, 1 session compared.')
  })

  it('exits with 1 for a difference that is still there after 15 seconds', async () => {
    const result = await check({
      read,
      live: async () => live({ state: 'finished' }),
    })

    expect(result).toMatchObject({ code: 1, waits: [15_000] })
    expect(result.text).toContain('tool running  876 finished')
  })

  it('does not count a difference that is gone at the second look', async () => {
    let looks = 0
    const result = await check({
      read,
      live: async () => live(looks++ ? {} : { state: 'finished' }),
    })

    expect(result.code).toBe(0)
  })

  it('exits with 2 when the live view cannot be read', async () => {
    const result = await check({
      read,
      live: async () => {
        throw new Error('HTTP 503')
      },
    })

    expect(result.code).toBe(2)
    expect(result.text).toContain('could not compare: live view: HTTP 503')
  })

  it('exits with 2 when a record of the tool cannot be read', async () => {
    const result = await check({
      read: async () => ({
        tools: [tool({ todos: null, unreadable: 'task folder: EACCES' })],
        notCompared: [],
      }),
      live: async () => live(),
    })

    expect(result.code).toBe(2)
  })
})

describe('regular run', () => {
  let dir: string | undefined
  afterEach(() => dir && rm(dir, { recursive: true, force: true }))

  async function setup() {
    dir = await mkdtemp(join(tmpdir(), 'live-view-run-'))
    const state = { total: 2, complete: true, requests: 0, entry: true }
    const entries: string[][] = []
    const create = () =>
      createLiveViewRun({
        tools: async () => [tool()],
        live: async () => {
          state.requests++
          const side = live({ total: state.total })
          return {
            sides: new Map(state.total ? [['agex_1', side]] : []),
            complete: state.complete,
            next: null,
          }
        },
        notify: async (_differences, lines) => {
          if (!state.entry) throw new Error('HTTP 503')
          entries.push(lines)
        },
        log: () => {},
        stateFile: join(dir!, 'check.json'),
        now: () => NOW,
      })
    return { state, entries, create, run: create() }
  }

  it('reports a difference at the second run, once, also after a restart', async () => {
    const { state, entries, create, run } = await setup()
    state.total = 3

    await run.pass()
    expect(entries).toHaveLength(0)
    await run.pass()
    expect(entries).toHaveLength(1)
    await run.pass()
    await create().pass()
    expect(entries).toHaveLength(1)
    expect(state.requests).toBe(4)
  })

  it('starts over for a difference that was gone in between', async () => {
    const { state, entries, run } = await setup()
    for (const total of [3, 2, 3]) {
      state.total = total
      await run.pass()
    }
    expect(entries).toHaveLength(0)
  })

  it('writes the entry again at the next run when it failed', async () => {
    const { state, entries, run } = await setup()
    state.total = 3
    state.entry = false
    await run.pass()
    await run.pass()
    state.entry = true
    await run.pass()

    expect(entries).toHaveLength(1)
  })

  it('takes nothing from a session that a partial answer left out', async () => {
    const { state, entries, run } = await setup()
    state.total = 0
    state.complete = false
    await run.pass()
    await run.pass()

    expect(entries).toHaveLength(0)
  })
})
