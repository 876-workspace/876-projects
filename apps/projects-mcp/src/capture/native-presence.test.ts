import { mkdtemp, writeFile, appendFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { observeNativePresence, runNativePresence } from './native-presence'
import type { NativePresenceState } from '../types/native-presence'
import { createClient } from '../handlers.test-fixtures'

const presence = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }))
vi.mock('./process-presence', () => ({ startProcessPresence: presence.start }))

const state = (): NativePresenceState => ({
  sessionId: null,
  activeTasks: new Set(),
  hasObservedWork: false,
  ended: false,
})
const codex = (type: string, turn = 'root') => ({
  type: 'event_msg',
  payload: { type, turn_id: turn },
})
const muse = (kind: string, task = 'root', session = 'native-1') => ({
  stream: { kind: 'session', id: session },
  payload_type: 'runtime.session.task',
  payload: { event: { kind, task_id: task } },
})
const museRun = (
  eventKind: string,
  run = 'run-1',
  session = 'native-1',
  terminal?: string
) => ({
  stream: { kind: 'session', id: session },
  payload_type: 'runtime.session',
  payload: {
    kind: 'run',
    run_id: run,
    event: {
      kind: eventKind,
      ...(terminal ? { terminal } : {}),
    },
  },
})

describe('native root presence lifecycle', () => {
  it.each(['codex', 'muse'] as const)(
    'pauses %s renewal while idle, resumes actual work and stops after finalization',
    async (harness) => {
      const directory = await mkdtemp(join(tmpdir(), '876-native-presence-'))
      const path = join(directory, 'session.jsonl')
      const nativeSessionId = 'native-1'
      const { client } = createClient()
      let runStatus = 'implementing'
      let executionStatus = 'running'
      vi.spyOn(client.delivery.sessions, 'retrieve').mockResolvedValue({
        data: {
          object: 'projects.harness-session',
          id: 'session',
          tenantId: 'tenant',
          projectId: 'project',
          repositoryId: null,
          userId: null,
          harnessKey: harness === 'muse' ? 'muse-code' : 'codex',
          harnessVersion: null,
          clientName: null,
          clientVersion: null,
          externalSessionId: nativeSessionId,
          sourceRef: 'native:test',
          parentSessionId: null,
          status: 'active',
          startedAt: 1,
          endedAt: null,
          lastSeenAt: 1,
          metadata: null,
          createdAt: 1,
          updatedAt: 1,
        },
        error: null,
      })
      const executionLookup = vi
        .spyOn(client.delivery.executions, 'retrieve')
        .mockResolvedValue({
          get data() {
            return { status: executionStatus }
          },
          error: null,
        } as never)
      let releaseCheckpoint: (() => void) | undefined
      executionLookup.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseCheckpoint = () =>
              resolve({
                data: { status: executionStatus },
                error: null,
              } as never)
          })
      )
      vi.spyOn(client.delivery.runs, 'retrieve').mockImplementation(
        async () => ({ data: { status: runStatus }, error: null }) as never
      )
      const lifetime = new AbortController()
      const observed = vi.fn()
      let acknowledgeObserver: ((response: Response) => void) | undefined
      const heartbeat = vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            acknowledgeObserver = resolve
          })
      )
      vi.stubGlobal('fetch', heartbeat)
      let now = Date.now()
      const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
      presence.start.mockImplementation((...args) => {
        args[7]?.()
        return presence.stop
      })
      presence.stop.mockClear()
      presence.start.mockClear()
      let done: Promise<void> | undefined
      try {
        await writeFile(
          path,
          harness === 'muse'
            ? `${JSON.stringify(muse('started', 'root', nativeSessionId))}\n`
            : `${JSON.stringify({ type: 'session_meta', payload: { id: nativeSessionId } })}\n${JSON.stringify(codex('task_started'))}\n`
        )
        done = runNativePresence(
          client,
          {
            organizationId: 'org',
            apiUrl: 'https://example.test',
            secretKey: 'unused',
          },
          {
            PROJECTS_EXTERNAL_SESSION_ID: nativeSessionId,
            PROJECTS_HARNESS_SESSION_ID: 'session',
            PROJECTS_EXECUTION_ID: 'execution',
            PROJECTS_RUN_ID: 'run',
            PROJECTS_OBSERVER_CREDENTIAL: 'fixture-observer-token',
          },
          path,
          harness,
          process.pid,
          lifetime.signal,
          vi.fn(),
          undefined,
          observed
        )
        await vi.waitFor(() => expect(presence.start).toHaveBeenCalledOnce(), {
          timeout: 7000,
        })
        expect(observed).not.toHaveBeenCalled()
        await vi.waitFor(() => expect(heartbeat).toHaveBeenCalledOnce())
        acknowledgeObserver?.(new Response('{}', { status: 200 }))
        await vi.waitFor(() => expect(observed).toHaveBeenCalledOnce())
        await appendFile(
          path,
          harness === 'muse'
            ? `${JSON.stringify(muse('completed', 'child', nativeSessionId))}\n`
            : `${JSON.stringify(codex('task_complete', 'child'))}\n`
        )
        await new Promise((resolve) => setTimeout(resolve, 1100))
        expect(presence.stop).not.toHaveBeenCalled()
        await appendFile(
          path,
          harness === 'muse'
            ? `${JSON.stringify(muse('completed', 'root', nativeSessionId))}\n`
            : `${JSON.stringify(codex('task_complete'))}\n`
        )
        await vi.waitFor(() => expect(presence.stop).toHaveBeenCalledOnce(), {
          timeout: 3000,
        })
        releaseCheckpoint?.()
        await appendFile(
          path,
          harness === 'muse'
            ? `${JSON.stringify(muse('started', 'next-turn', nativeSessionId))}\n`
            : `${JSON.stringify(codex('task_started', 'next-turn'))}\n`
        )
        await vi.waitFor(
          () => expect(presence.start).toHaveBeenCalledTimes(2),
          { timeout: 3000 }
        )
        const onLeaseLost = presence.start.mock.calls[1]?.[5]
        expect(onLeaseLost).toBeTypeOf('function')
        onLeaseLost?.('renewal')
        now += 25_000
        await vi.waitFor(
          () => expect(presence.start).toHaveBeenCalledTimes(3),
          { timeout: 3000 }
        )
        presence.stop.mockClear()
        runStatus = 'completed'
        now += 6_000
        await new Promise((resolve) => setTimeout(resolve, 1100))
        expect(presence.stop).not.toHaveBeenCalled()
        executionStatus = 'completed'
        now += 6_000
        await vi.waitFor(() => expect(presence.stop).toHaveBeenCalledOnce(), {
          timeout: 7000,
        })
        await done
      } finally {
        releaseCheckpoint?.()
        lifetime.abort()
        await done
        nowSpy.mockRestore()
        vi.unstubAllGlobals()
        await rm(directory, { recursive: true, force: true })
      }
    },
    18000
  )
  it('keeps Codex root work active when a delegate finishes, then stops on root completion', () => {
    const current = state()
    observeNativePresence(
      current,
      { type: 'session_meta', payload: { id: 'native-1' } },
      'codex',
      'native-1'
    )
    for (const event of [
      codex('task_started'),
      codex('task_started', 'child'),
      codex('task_complete', 'child'),
    ])
      observeNativePresence(current, event, 'codex', 'native-1')
    expect([...current.activeTasks]).toEqual(['root'])
    observeNativePresence(current, codex('task_complete'), 'codex', 'native-1')
    expect([...current.activeTasks]).toEqual([])
  })

  it('rejects another native Codex session and ignores unbound activity', () => {
    const current = state()
    observeNativePresence(current, codex('task_started'), 'codex', 'native-1')
    expect(current.activeTasks.size).toBe(0)
    expect(() =>
      observeNativePresence(
        current,
        { type: 'session_meta', payload: { id: 'other' } },
        'codex',
        'native-1'
      )
    ).toThrow('native-session-mismatch')
  })

  it('clears Codex work on interruption without a turn ID', () => {
    const current = state()
    current.sessionId = 'native-1'
    observeNativePresence(current, codex('task_started'), 'codex', 'native-1')
    observeNativePresence(
      current,
      { type: 'event_msg', payload: { type: 'turn_aborted' } },
      'codex',
      'native-1'
    )
    expect(current.activeTasks.size).toBe(0)
  })

  it('keeps the Muse root visible while another task ends and ignores unrelated sessions', () => {
    const current = state()
    for (const event of [
      muse('started'),
      muse('started', 'child'),
      muse('completed', 'child'),
      muse('completed', 'root', 'other'),
    ])
      observeNativePresence(current, event, 'muse', 'native-1')
    expect([...current.activeTasks]).toEqual(['root'])
    observeNativePresence(current, muse('completed'), 'muse', 'native-1')
    expect(current.activeTasks.size).toBe(0)
  })

  it('uses only inner lifecycle records from Muse frames in committed order', () => {
    const current = state()
    observeNativePresence(
      current,
      {
        retained_frame: 'session_task_transaction',
        stream: { kind: 'session', id: 'native-1' },
        payload_type: 'runtime.session.task',
        payload: { event: { kind: 'started', task_id: 'outer-decoy' } },
        children: [
          muse('started'),
          muse('completed'),
          muse('started', 'other', 'other-session'),
          muse('started', 'child'),
          { payload_type: 'tool', payload: { content: 'private' } },
        ].map((row) => ({ record_json: JSON.stringify(row) })),
      },
      'muse',
      'native-1'
    )
    expect(current).toEqual({
      sessionId: 'native-1',
      activeTasks: new Set(['child']),
      hasObservedWork: true,
      ended: false,
    })
    observeNativePresence(
      current,
      {
        retained_frame: 'session_end_transaction',
        children: [
          {
            record_json: JSON.stringify({
              stream: { kind: 'session', id: 'native-1' },
              payload_type: 'session.end',
              payload: {},
            }),
          },
        ],
      },
      'muse',
      'native-1'
    )
    expect(current).toEqual({
      sessionId: 'native-1',
      activeTasks: new Set(),
      hasObservedWork: true,
      ended: true,
    })
  })

  it.each([
    {},
    { children: [null] },
    { children: [{ record_json: 123 }] },
    {
      children: [
        { record_json: JSON.stringify(muse('started')) },
        { record_json: '{' },
      ],
    },
  ])(
    'rejects malformed retained transactions without partially activating work: %j',
    (invalid) => {
      const current = state()
      expect(() =>
        observeNativePresence(
          current,
          { retained_frame: 'session_task_transaction', ...invalid },
          'muse',
          'native-1'
        )
      ).toThrow()
      expect(current).toEqual(state())
    }
  )

  it.each(['completed', 'failed', 'cancelled'])(
    'holds Muse presence for the open turn bracket and releases on %s',
    (terminal) => {
      const current = state()
      observeNativePresence(current, museRun('started'), 'muse', 'native-1')
      expect([...current.activeTasks]).toEqual(['run:run-1'])
      expect(current.hasObservedWork).toBe(true)
      observeNativePresence(
        current,
        museRun('terminal', 'run-1', 'native-1', terminal),
        'muse',
        'native-1'
      )
      expect(current.activeTasks.size).toBe(0)
    }
  )

  it('keeps Muse run brackets apart from task ids and ignores other sessions', () => {
    const current = state()
    for (const event of [
      museRun('started', 'shared'),
      muse('started', 'shared'),
      museRun('terminal', 'shared', 'other-session', 'completed'),
      muse('completed', 'shared', 'other-session'),
    ])
      observeNativePresence(current, event, 'muse', 'native-1')
    expect([...current.activeTasks].sort()).toEqual(['run:shared', 'shared'])
    observeNativePresence(
      current,
      museRun('terminal', 'shared', 'native-1', 'completed'),
      'muse',
      'native-1'
    )
    expect([...current.activeTasks]).toEqual(['shared'])
  })

  it('does not mistake Muse scheduling, tools, or an open session for active work', () => {
    const current = state()
    for (const kind of [
      'proposed',
      'accepted',
      'scheduled',
      'side_effect_intent',
    ])
      observeNativePresence(current, muse(kind), 'muse', 'native-1')
    expect(current.activeTasks.size).toBe(0)
  })

  it('ends Muse presence on session exit and accepts real resumed task events', () => {
    const current = state()
    observeNativePresence(current, muse('started'), 'muse', 'native-1')
    observeNativePresence(
      current,
      {
        stream: { kind: 'session', id: 'native-1' },
        payload_type: 'session.end',
        payload: {},
      },
      'muse',
      'native-1'
    )
    expect(current).toEqual({
      sessionId: 'native-1',
      activeTasks: new Set(),
      hasObservedWork: true,
      ended: true,
    })
    observeNativePresence(
      current,
      muse('started', 'resumed'),
      'muse',
      'native-1'
    )
    expect(current).toEqual({
      sessionId: 'native-1',
      activeTasks: new Set(['resumed']),
      hasObservedWork: true,
      ended: false,
    })
  })
})

describe('observer heartbeat', () => {
  async function setup(options: { lines: string[] }) {
    const directory = await mkdtemp(join(tmpdir(), '876-native-heartbeat-'))
    const path = join(directory, 'session.jsonl')
    const { client } = createClient()
    vi.spyOn(client.delivery.sessions, 'retrieve').mockResolvedValue({
      data: {
        externalSessionId: 'native-1',
        harnessKey: 'codex',
      },
      error: null,
    } as never)
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
      data: { status: 'implementing' },
      error: null,
    } as never)
    presence.start.mockReturnValue(presence.stop)
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValue({ ok: true } as Response)
    vi.stubGlobal('fetch', fetchMock)
    await writeFile(
      path,
      options.lines.join('\n') + (options.lines.length ? '\n' : '')
    )
    return { directory, path, client, fetchMock }
  }

  it('heartbeats event counters with the observer credential', async () => {
    const { directory, path, client, fetchMock } = await setup({
      lines: [
        JSON.stringify({ type: 'session_meta', payload: { id: 'native-1' } }),
        JSON.stringify(codex('task_started')),
      ],
    })
    const lifetime = new AbortController()
    let now = 1_700_000_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const done = runNativePresence(
      client,
      {
        organizationId: 'org',
        apiUrl: 'https://example.test',
        secretKey: 'unused',
      },
      {
        PROJECTS_EXTERNAL_SESSION_ID: 'native-1',
        PROJECTS_HARNESS_SESSION_ID: 'session',
        PROJECTS_EXECUTION_ID: 'execution',
        PROJECTS_RUN_ID: 'run',
        PROJECTS_OBSERVER_CREDENTIAL: 'observer-token',
      },
      path,
      'codex',
      process.pid,
      lifetime.signal,
      vi.fn()
    )
    try {
      await vi.waitFor(() => expect(presence.start).toHaveBeenCalled(), {
        timeout: 7000,
      })
      now += 6_000
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled(), {
        timeout: 7000,
      })
      expect(fetchMock).toHaveBeenCalledWith(
        'https://example.test/v1/organizations/org/runtime/observers/heartbeat',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            authorization: 'Bearer observer-token',
          }),
        })
      )
      const body = JSON.parse(
        (fetchMock.mock.calls[0]?.[1] as { body: string }).body
      )
      expect(body).toEqual({
        recognizedEventsTotal: 2,
        malformedEventsTotal: 0,
        lastRecognizedEventAt: 1_700_000_000,
      })
    } finally {
      lifetime.abort()
      await done
      nowSpy.mockRestore()
      vi.unstubAllGlobals()
      await rm(directory, { recursive: true, force: true })
    }
  }, 18000)

  it('survives corrupt records and counts them as malformed', async () => {
    const { directory, path, client, fetchMock } = await setup({
      lines: [
        JSON.stringify({ type: 'session_meta', payload: { id: 'native-1' } }),
        '{corrupt record',
        JSON.stringify(codex('task_started')),
      ],
    })
    const lifetime = new AbortController()
    let now = 1_700_000_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const done = runNativePresence(
      client,
      {
        organizationId: 'org',
        apiUrl: 'https://example.test',
        secretKey: 'unused',
      },
      {
        PROJECTS_EXTERNAL_SESSION_ID: 'native-1',
        PROJECTS_HARNESS_SESSION_ID: 'session',
        PROJECTS_EXECUTION_ID: 'execution',
        PROJECTS_RUN_ID: 'run',
        PROJECTS_OBSERVER_CREDENTIAL: 'observer-token',
      },
      path,
      'codex',
      process.pid,
      lifetime.signal,
      vi.fn()
    )
    try {
      // The corrupt line neither crashes the companion nor blocks work.
      await vi.waitFor(() => expect(presence.start).toHaveBeenCalled(), {
        timeout: 7000,
      })
      now += 6_000
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled(), {
        timeout: 7000,
      })
      const body = JSON.parse(
        (fetchMock.mock.calls[0]?.[1] as { body: string }).body
      )
      expect(body).toEqual({
        recognizedEventsTotal: 2,
        malformedEventsTotal: 1,
        lastRecognizedEventAt: 1_700_000_000,
      })
    } finally {
      lifetime.abort()
      await done
      nowSpy.mockRestore()
      vi.unstubAllGlobals()
      await rm(directory, { recursive: true, force: true })
    }
  }, 18000)

  it('sends no heartbeat without an observer credential', async () => {
    const { directory, path, client, fetchMock } = await setup({
      lines: [
        JSON.stringify({ type: 'session_meta', payload: { id: 'native-1' } }),
        JSON.stringify(codex('task_started')),
      ],
    })
    const lifetime = new AbortController()
    let now = 1_700_000_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const done = runNativePresence(
      client,
      {
        organizationId: 'org',
        apiUrl: 'https://example.test',
        secretKey: 'unused',
      },
      {
        PROJECTS_EXTERNAL_SESSION_ID: 'native-1',
        PROJECTS_HARNESS_SESSION_ID: 'session',
        PROJECTS_EXECUTION_ID: 'execution',
        PROJECTS_RUN_ID: 'run',
      },
      path,
      'codex',
      process.pid,
      lifetime.signal,
      vi.fn()
    )
    try {
      await vi.waitFor(() => expect(presence.start).toHaveBeenCalled(), {
        timeout: 7000,
      })
      now += 6_000
      await new Promise((resolve) => setTimeout(resolve, 1500))
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      lifetime.abort()
      await done
      nowSpy.mockRestore()
      vi.unstubAllGlobals()
      await rm(directory, { recursive: true, force: true })
    }
  }, 18000)
})
