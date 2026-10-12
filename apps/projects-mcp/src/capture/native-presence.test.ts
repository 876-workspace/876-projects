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
  it('runs the lease companion until the actual native root task ends', async () => {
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
        harnessKey: 'codex',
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
        `${JSON.stringify({ type: 'session_meta', payload: { id: nativeSessionId } })}\n${JSON.stringify(codex('task_started'))}\n`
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
        'codex',
        process.pid,
        lifetime.signal,
        vi.fn()
      )
      await vi.waitFor(() => expect(presence.start).toHaveBeenCalledOnce())
      await appendFile(
        path,
        `${JSON.stringify(codex('task_complete', 'child'))}\n`
      )
      await new Promise((resolve) => setTimeout(resolve, 1100))
      expect(presence.stop).not.toHaveBeenCalled()
      await appendFile(path, `${JSON.stringify(codex('task_complete'))}\n`)
      await done
      expect(presence.stop).toHaveBeenCalledOnce()
    } finally {
      lifetime.abort()
      await rm(directory, { recursive: true, force: true })
    }
  })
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
