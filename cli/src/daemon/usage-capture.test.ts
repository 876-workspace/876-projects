import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { recordUsageInputSchema, type RecordUsageInput } from '@876/projects'
import type { MachineOpenSession } from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findSessionFiles } from './session-artifacts.js'
import { captureUsage, createUsageCaptureState } from './usage-capture.js'
import {
  parseRescanOptions,
  runUsageRescan,
  type UsageRescanDeps,
} from './usage-rescan.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'usage-'))
})
afterEach(() => rm(home, { recursive: true, force: true }))

async function put(path: string, content = '') {
  const file = join(home, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, content)
  return file
}

const request = (id: string, output: number) =>
  `${JSON.stringify({
    requestId: id,
    timestamp: '2026-12-02T13:46:14Z',
    message: {
      id: `msg_${id}`,
      model: 'claude-opus-5-5',
      usage: { input_tokens: 10, output_tokens: output },
    },
  })}\n`

async function configure(accounts: Record<string, string>) {
  await put(
    '.876/accounts.json',
    JSON.stringify({
      accounts: {},
      instances: Object.fromEntries(
        Object.entries(accounts).map(([id, configDir]) => [
          id,
          { id, harness: 'claude', accountKey: id, configDir },
        ])
      ),
    })
  )
}

describe('session files', () => {
  it('finds every copy in the configured folders and leaves other accounts alone', async () => {
    await configure({ one: '~/.claude', two: '~/work-claude' })
    const copies = [
      await put('.claude/projects/a/s1.jsonl'),
      await put('.claude/projects/b/s1.jsonl'),
      await put('work-claude/projects/a/s1.jsonl'),
    ]
    await put('.claude-account9/projects/a/s1.jsonl')
    await put('.claude/projects/a/s10.jsonl')
    const agent = await put(
      '.claude/projects/a/s1/subagents/team/agent-x7.jsonl'
    )
    // The same folder under a second name is not a second copy.
    await symlink(join(home, '.claude'), join(home, 'link'))
    const found = await findSessionFiles({
      homeDir: home,
      harness: 'claude-code',
      nativeSessionId: 's1',
      configDir: join(home, 'link'),
    })
    expect([...found.main].sort()).toEqual([...copies].sort())
    expect(found.agents).toEqual([{ path: agent, agentId: 'x7' }])
  })

  it('finds a Codex session by the end of its name, and the sub-agents it started', async () => {
    const meta = (id: string, parent?: string) =>
      `${JSON.stringify({ type: 'session_meta', payload: { id, parent_thread_id: parent } })}\n`
    const rollout = (day: string, id: string, parent?: string) =>
      put(
        `.codex/sessions/2026/12/${day}/rollout-2026-12-${day}T10-00-00-${id}.jsonl`,
        meta(id, parent)
      )
    const main = await rollout('05', 'aa')
    const archived = await put(
      '.codex/archived_sessions/rollout-2026-12-05T10-00-00-aa.jsonl',
      meta('aa')
    )
    await rollout('05', 'aa-other')
    const child = await rollout('06', 'bb', 'aa')
    const grandchild = await rollout('06', 'cc', 'bb')
    await rollout('06', 'dd', 'zz')
    const found = await findSessionFiles({
      homeDir: home,
      harness: 'codex',
      nativeSessionId: 'aa',
    })
    expect([...found.main].sort()).toEqual([main, archived].sort())
    expect(found.agents).toEqual([
      { path: child, agentId: 'bb' },
      { path: grandchild, agentId: 'cc' },
    ])
  })

  it('does not follow a session id into another folder', async () => {
    await put('.claude/projects/secret.jsonl')
    await put('.claude/projects/a/x.jsonl')
    expect(
      await findSessionFiles({
        homeDir: home,
        harness: 'claude',
        nativeSessionId: '../secret',
      })
    ).toEqual({ main: [], agents: [] })
  })
})

describe('usage capture', () => {
  async function setup(
    nativeRef: string | null = 'claude-code:s1',
    harness?: string
  ) {
    const queued: { key: string; body: RecordUsageInput }[] = []
    const logs: string[] = []
    const state = createUsageCaptureState()
    let tracking = true
    const capture = (final: boolean) =>
      captureUsage({
        deps: {
          api: {
            session: async () => null,
            usageTrackingEnabled: async () => tracking,
          },
          outbox: {
            enqueue: async (key, _execution, op) => {
              queued.push({ key, body: op.body as RecordUsageInput })
            },
          },
          homeDir: home,
          machineId: 'm1',
          log: (message) => logs.push(message),
        },
        entry: {
          nativeRef,
          launch: { command: [], accountRef: 'work', harness },
        },
        executionId: 'agex_1',
        state,
        final,
        session: {
          projectId: 'prj_1',
          identity: { model: { value: null } },
        } as never,
      })
    return {
      queued,
      logs,
      state,
      capture,
      stopTracking: () => (tracking = false),
    }
  }
  const keysOf = (body: RecordUsageInput) =>
    body.observations.map((row) => [row.requestKey, row.outputTokens])

  it('sends a request again only when its counts changed', async () => {
    const s = await setup()
    const file = await put(
      '.claude/projects/a/s1.jsonl',
      request('r1', 5) + request('r2', 1)
    )
    await s.capture(false)
    await s.capture(false)
    expect(s.queued.map(({ body }) => keysOf(body))).toEqual([
      [
        ['claude:r1', 5],
        ['claude:r2', 1],
      ],
    ])

    // A line without its end waits for the rest of it.
    const next = request('r3', 3)
    await appendFile(file, request('r2', 40) + next.slice(0, 50))
    await s.capture(false)
    await appendFile(file, next.slice(50))
    s.state.harnessTotalTokens = 78
    await s.capture(true)
    expect(s.queued.slice(1).map(({ body }) => body)).toEqual([
      {
        observations: [
          expect.objectContaining({ outputTokens: 40, accountRef: 'work' }),
        ],
      },
      {
        observations: [expect.objectContaining({ requestKey: 'claude:r3' })],
        final: true,
        harnessTotalTokens: 78,
      },
    ])
    expect(new Set(s.queued.map(({ key }) => key)).size).toBe(3)
    expect(s.logs).toEqual([])
  })

  it('reads a file that became shorter from its start', async () => {
    const s = await setup()
    await put(
      '.claude/projects/a/s1.jsonl',
      request('r1', 5) + request('r2', 1)
    )
    await s.capture(false)
    await put('.claude/projects/a/s1.jsonl', request('r9', 9))
    await s.capture(false)
    expect(keysOf(s.queued[1]!.body)).toEqual([['claude:r9', 9]])
  })

  it('says once that an ended session left no file, and that a read session is finished', async () => {
    const s = await setup()
    await s.capture(false)
    expect([s.queued, s.logs]).toEqual([[], []])
    await s.capture(true)
    expect(s.queued.map(({ body }) => body)).toEqual([
      { observations: [], fileMissing: true },
    ])
    expect(s.logs).toEqual([
      'usage: no claude-code session file found for agex_1',
    ])

    await put('.claude/projects/a/s1.jsonl', request('r1', 5))
    await s.capture(false)
    await s.capture(true)
    expect(s.queued.at(-1)!.body).toEqual({ observations: [], final: true })
  })

  it('finds the session that a hook registered for a launch without a reference', async () => {
    const s = await setup(null, 'codex')
    await s.capture(false)
    expect(s.queued).toEqual([])
    await put(
      '.876/sessions/thread_1.json',
      JSON.stringify({ harness: 'codex', sessionId: 'agex_1' })
    )
    const fixture = await readFile(
      join(__dirname, '__fixtures__', 'usage', 'codex-rollout.jsonl'),
      'utf8'
    )
    await put('.codex/sessions/2026/12/02/rollout-thread_1.jsonl', fixture)
    await s.capture(true)
    const read = s.queued.find(({ body }) => body.final)!
    expect(read.body.observations.length).toBeGreaterThan(0)
  })

  it('says that the session of a readable tool is not known', async () => {
    const s = await setup(null, 'codex')
    await s.capture(true)
    expect(s.queued.map(({ body }) => body)).toEqual([
      { observations: [], fileMissing: true },
    ])
    expect(s.logs).toEqual(['usage: the codex session of agex_1 is not known'])
  })

  it('sends what a tool printed under its execution, and nothing for a tool without usage', async () => {
    const agy = await setup('agy:conv')
    await agy.capture(true)
    expect(agy.queued).toEqual([])
    agy.state.output.set('3', {
      harness: 'agy',
      id: '3',
      grain: 'turn',
      rawModel: 'gemini-3.8-pro',
      inputTokens: 7,
      outputTokens: 2,
      observedAt: 1_798_000_000,
    })
    agy.state.harnessTotalTokens = 9
    await agy.capture(true)
    expect(agy.queued.map(({ body }) => body)).toEqual([
      {
        observations: [
          expect.objectContaining({
            requestKey: 'agy:agex_1:3',
            source: 'harness-output',
            nativeSessionId: 'conv',
          }),
        ],
        final: true,
        harnessTotalTokens: 9,
      },
    ])
    // The parts of a record that only the machine needs stay there.
    expect(recordUsageInputSchema.safeParse(agy.queued[0]!.body).success).toBe(
      true
    )

    const unknown = await setup('cursor:s1')
    await unknown.capture(true)
    expect([unknown.queued, unknown.logs]).toEqual([[], []])
  })

  it('logs once why a session cannot be read', async () => {
    const s = await setup('grok:s1')
    await put('.grok/sessions/repo/s1/usage.json', '{')
    await s.capture(false)
    await s.capture(true)
    expect(s.queued).toEqual([])
    expect(s.logs).toEqual([
      'usage: grok session of agex_1 not read: SyntaxError',
    ])
  })

  it('reads nothing when tracking is off', async () => {
    const s = await setup()
    await put('.claude/projects/a/s1.jsonl', request('r1', 5))
    s.stopTracking()
    await s.capture(true)
    expect(s.queued).toEqual([])
  })
})

describe('usage rescan', () => {
  const session = (
    id: string,
    nativeRef: string,
    overrides: Partial<MachineOpenSession> = {}
  ) =>
    ({
      id,
      nativeRef,
      projectId: 'prj_1',
      endedAt: '2026-12-02T14:00:00Z',
      usageTokens: 10,
      ...overrides,
    }) as MachineOpenSession

  function setup(rows: MachineOpenSession[]) {
    const sent: { id: string; body: RecordUsageInput }[] = []
    const lines: string[] = []
    const failing = new Set<string>()
    const deps: UsageRescanDeps = {
      homeDir: home,
      sessions: async () => rows,
      trackingEnabled: async (id) => id !== 'prj_off',
      record: async (id, body) => {
        if (failing.has(id)) throw new Error('refused')
        sent.push({ id, body })
        return {
          inserted: body.observations.length,
          updated: 0,
          unchanged: 0,
          conflicts: 0,
          removed: 0,
        } as never
      },
    }
    const run = (apply: boolean) =>
      runUsageRescan(
        deps,
        { log: (line) => lines.push(line) },
        { since: 0, apply, json: false }
      )
    return { sent, lines, failing, run }
  }

  it('compares without sending, and sends a shared session once', async () => {
    await put(
      '.claude/projects/a/s1.jsonl',
      request('r1', 5) + request('r2', 1)
    )
    const s = setup([
      session('agex_2', 'claude-code:s1'),
      session('agex_1', 'claude-code:s1', { usageTokens: 6 }),
    ])
    expect(await s.run(false)).toBe(0)
    expect(s.sent).toEqual([])
    expect(s.lines[0]).toBe(
      'claude-code agex_2 and 1 more: stored 16, files 26, difference +10'
    )
    expect(await s.run(true)).toBe(0)
    expect(s.sent).toEqual([
      {
        id: 'agex_2',
        body: {
          observations: [expect.anything(), expect.anything()],
          scan: {
            id: expect.any(String),
            nativeSessionId: 's1',
            done: true,
          },
          final: true,
        },
      },
    ])
  })

  it('reads a Codex session with its sub-agent, but not one that has its own execution', async () => {
    const rollout = (id: string, total: number, parent?: string) =>
      put(
        `.codex/sessions/2026/12/05/rollout-2026-12-05T10-00-00-${id}.jsonl`,
        [
          { type: 'session_meta', payload: { id, parent_thread_id: parent } },
          {
            type: 'token_usage_record',
            timestamp: '2026-12-05T10:00:09Z',
            payload: {
              response_id: `resp_${id}`,
              usage: { input_tokens: total, output_tokens: 1 },
            },
          },
        ]
          .map((entry) => `${JSON.stringify(entry)}\n`)
          .join('')
      )
    await rollout('aa', 10)
    await rollout('bb', 20, 'aa')
    await rollout('cc', 40, 'aa')
    const s = setup([
      session('agex_1', 'codex:aa'),
      session('agex_2', 'codex:cc'),
    ])
    await s.run(true)
    expect(
      s.sent.map(({ id, body }) => [
        id,
        body.observations.map((row) => [row.requestKey, row.nativeAgentId]),
      ])
    ).toEqual([
      [
        'agex_1',
        [
          ['codex:resp_aa', undefined],
          ['codex:resp_bb', 'bb'],
        ],
      ],
      ['agex_2', [['codex:resp_cc', undefined]]],
    ])
  })

  it('does not finish a session that still runs, so that newer requests stay', async () => {
    await put('.claude/projects/a/s1.jsonl', request('r1', 5))
    const s = setup([
      session('agex_2', 'claude-code:s1', { endedAt: null }),
      session('agex_1', 'claude-code:s1'),
    ])
    await s.run(true)
    expect(s.sent[0]!.body.scan?.done).toBe(false)
    expect(s.sent[0]!.body.final).toBeUndefined()
  })

  it('goes on after a failure and a missing file, and reads nothing where tracking is off', async () => {
    await put('.claude/projects/a/s1.jsonl', request('r1', 5))
    await put('.claude/projects/a/s4.jsonl', request('r4', 5))
    const s = setup([
      session('agex_1', 'claude-code:s1'),
      session('agex_2', 'claude-code:s2'),
      session('agex_3', 'claude-code:s4', { projectId: 'prj_off' }),
      session('agex_4', 'claude-code:s4b'),
    ])
    s.failing.add('agex_1')
    expect(await s.run(true)).toBe(1)
    expect(s.sent.map(({ id, body }) => [id, body.fileMissing])).toEqual([
      ['agex_2', true],
      ['agex_4', true],
    ])
    expect(s.lines.slice(0, 3)).toEqual([
      'claude-code agex_1: failed: refused',
      'claude-code agex_2: stored 10, no session file on this machine',
      'claude-code agex_3: usage tracking is off, not read',
    ])
  })

  it('refuses a date or an option that it does not know', () => {
    expect(parseRescanOptions(['--since', '2026-12-01'], 0)?.since).toBe(
      Date.parse('2026-12-01') / 1000
    )
    expect(parseRescanOptions([], 40 * 86_400)?.since).toBe(10 * 86_400)
    for (const flags of [
      ['--since', 'yesterday'],
      ['--execution'],
      ['--unknown', 'x'],
    ])
      expect(parseRescanOptions(flags, 0)).toBeNull()
  })
})
