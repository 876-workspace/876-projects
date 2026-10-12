import { mkdtemp, writeFile, appendFile, readFile, rm } from 'node:fs/promises'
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

describe('native root presence lifecycle', () => {
  it.each(['codex', 'muse'] as const)(
    'runs the %s lease companion until the actual native root task ends',
    async (harness) => {
      const framedMuse = (
        await readFile(
          new URL('./fixtures/muse-retained-presence.jsonl', import.meta.url),
          'utf8'
        )
      )
        .trim()
        .split('\n')
      const directory = await mkdtemp(join(tmpdir(), '876-native-presence-'))
      const path = join(directory, 'session.jsonl')
      const nativeSessionId = 'native-1'
      const { client } = createClient()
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
      const lifetime = new AbortController()
      presence.start.mockReturnValue(presence.stop)
      presence.stop.mockClear()
      presence.start.mockClear()
      try {
        await writeFile(
          path,
          harness === 'muse'
            ? `${framedMuse[0]}\n`
            : `${JSON.stringify({ type: 'session_meta', payload: { id: nativeSessionId } })}\n${JSON.stringify(codex('task_started'))}\n`
        )
        const done = runNativePresence(
          client,
          {
            organizationId: 'org',
            apiUrl: 'https://example.test',
            secretKey: 'unused',
          },
          {
            PROJECTS_EXTERNAL_SESSION_ID: nativeSessionId,
            PROJECTS_HARNESS_SESSION_ID: 'session',
          },
          path,
          harness,
          process.pid,
          lifetime.signal,
          vi.fn()
        )
        await vi.waitFor(() => expect(presence.start).toHaveBeenCalledOnce())
        await appendFile(
          path,
          harness === 'muse'
            ? `${framedMuse[1]}\n`
            : `${JSON.stringify(codex('task_complete', 'child'))}\n`
        )
        await new Promise((resolve) => setTimeout(resolve, 1100))
        expect(presence.stop).not.toHaveBeenCalled()
        await appendFile(
          path,
          harness === 'muse'
            ? `${framedMuse[2]}\n`
            : `${JSON.stringify(codex('task_complete'))}\n`
        )
        await done
        expect(presence.stop).toHaveBeenCalledOnce()
      } finally {
        lifetime.abort()
        await rm(directory, { recursive: true, force: true })
      }
    }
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
      ended: false,
    })
  })
})
