import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'

import {
  OFFLINE_REX_MAX_AGE_MS,
  OUTBOX_MAX_AGE_MS,
  Outbox,
  runtimeEventsKey,
  type Delivery,
  type QueuedOp,
} from './outbox.js'

function createRuntimeEvent(
  overrides: Partial<RuntimeEventIngest> = {}
): RuntimeEventIngest {
  return {
    sourceEventId: 'native_1:0:0',
    credentialId: '',
    occurredAt: 1_800_000_000,
    organizationId: 'org_123',
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessKey: 'claude',
    harnessVersion: null,
    source: 'native-log',
    kind: 'turn.started',
    turnId: 't1',
    nativeItemId: null,
    safeAttributes: { provenance: 'stream' },
    ...overrides,
  }
}

describe('Outbox', () => {
  let dir: string
  let file: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), '876-outbox-'))
    file = join(dir, 'outbox.jsonl')
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('builds runtime-events keys from observerId and the first sourceEventId', () => {
    const events = [
      createRuntimeEvent({ sourceEventId: 'native_1:10:0' }),
      createRuntimeEvent({ sourceEventId: 'native_1:20:0' }),
    ]

    expect(runtimeEventsKey('rtobs_1', events)).toBe('re:rtobs_1:native_1:10:0')
    expect(runtimeEventsKey('rtobs_1', [])).toBe('re:rtobs_1:')
  })

  it('persists runtime-events lines with empty credentialId and no token', async () => {
    const deliver = vi.fn<(_op: QueuedOp) => Promise<Delivery>>()
    const outbox = new Outbox(file, deliver, {
      now: () => 10_000,
      warn: vi.fn(),
      onError: vi.fn(),
      onDelivered: vi.fn(),
    })
    const events = [
      createRuntimeEvent({
        sourceEventId: 'native_1:0:0',
        credentialId: 'rtcred_should_not_persist',
      }),
      createRuntimeEvent({
        sourceEventId: 'native_1:12:0',
        credentialId: 'pjrt_secret_should_not_persist',
      }),
    ]
    const key = runtimeEventsKey('rtobs_1', events)

    await outbox.enqueue(key, 'agex_1', {
      kind: 'runtime-events',
      body: { observerId: 'rtobs_1', events },
    })

    const raw = await readFile(file, 'utf8')
    const lines = raw.trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(raw).not.toContain('rtcred_should_not_persist')
    expect(raw).not.toContain('pjrt_secret')
    const parsed = JSON.parse(lines[0]!) as Extract<
      QueuedOp,
      { kind: 'runtime-events' }
    >
    expect(parsed.key).toBe('re:rtobs_1:native_1:0:0')
    expect(parsed.kind).toBe('runtime-events')
    expect(parsed.body.observerId).toBe('rtobs_1')
    expect(parsed.body.events.map((event) => event.credentialId)).toEqual([
      '',
      '',
    ])
  })

  it('drops every batch of a stopped observer with one log line and asks for a new observer', async () => {
    const deliver = vi.fn<(_op: QueuedOp) => Promise<Delivery>>(async (op) =>
      op.kind === 'runtime-events' && op.body.observerId === 'rtobs_old'
        ? {
            ok: false,
            retry: false,
            observerGone: true,
            message: 'code: projects/runtime-binding-invalid',
          }
        : { ok: true }
    )
    const warn = vi.fn()
    const onObserverGone = vi.fn()
    const outbox = new Outbox(file, deliver, {
      now: () => 10_000,
      warn,
      onError: vi.fn(),
      onDelivered: vi.fn(),
      onObserverGone,
    })
    for (const [observerId, sourceEventId] of [
      ['rtobs_old', 'native_1:0:0'],
      ['rtobs_old', 'native_1:1:0'],
      ['rtobs_old', 'native_1:2:0'],
      ['rtobs_new', 'native_1:3:0'],
    ] as const) {
      const events = [createRuntimeEvent({ sourceEventId })]
      await outbox.enqueue(runtimeEventsKey(observerId, events), 'agex_1', {
        kind: 'runtime-events',
        body: { observerId, events },
      })
    }

    await outbox.flush()

    expect(deliver).toHaveBeenCalledTimes(2)
    expect(warn.mock.calls).toEqual([
      [
        'dropping 3 runtime event batches of stopped observer rtobs_old: code: projects/runtime-binding-invalid',
      ],
    ])
    expect(onObserverGone).toHaveBeenCalledExactlyOnceWith('agex_1', 'rtobs_old')
    expect(outbox.depth).toBe(0)
  })

  it('strips any persisted credentialId when loading from disk', async () => {
    const staleLine: QueuedOp = {
      key: 're:rtobs_1:native_1:0:0',
      executionId: 'agex_1',
      kind: 'runtime-events',
      body: {
        observerId: 'rtobs_1',
        events: [createRuntimeEvent({ credentialId: 'rtcred_stale' })],
      },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await writeFile(file, `${JSON.stringify(staleLine)}\n`, 'utf8')
    const delivered: QueuedOp[] = []
    const outbox = new Outbox(
      file,
      async (op) => {
        delivered.push(op)
        return { ok: true }
      },
      {
        now: () => 2000,
        warn: vi.fn(),
        onError: vi.fn(),
        onDelivered: vi.fn(),
      }
    )

    await outbox.load()
    await outbox.flush()

    expect(delivered).toHaveLength(1)
    const op = delivered[0] as Extract<QueuedOp, { kind: 'runtime-events' }>
    expect(op.body.events[0]?.credentialId).toBe('')
  })

  it('keeps existing duplicate key unless replace is true', async () => {
    const delivered: QueuedOp[] = []
    const outbox = new Outbox(
      file,
      async (op) => {
        delivered.push(op)
        return { ok: true }
      },
      {
        now: () => 1000,
        warn: vi.fn(),
        onError: vi.fn(),
        onDelivered: vi.fn(),
      }
    )

    await outbox.enqueue('heartbeat:agex_1', 'agex_1', {
      kind: 'runtime-update',
      body: { seq: 1 },
    })
    await outbox.enqueue('heartbeat:agex_1', 'agex_1', {
      kind: 'runtime-update',
      body: { seq: 2 },
    })
    await outbox.enqueue(
      'heartbeat:agex_1',
      'agex_1',
      {
        kind: 'runtime-update',
        body: { seq: 3 },
      },
      true
    )
    await outbox.flush()

    expect(delivered).toHaveLength(1)
    expect(delivered[0]?.body).toEqual({ seq: 3 })
  })

  it('drops non-retryable ops with one warning and clears them from disk', async () => {
    const warn = vi.fn()
    const onError = vi.fn()
    const onDelivered = vi.fn()
    const outbox = new Outbox(
      file,
      async () => ({
        ok: false,
        retry: false,
        message: 'HTTP 400: invalid payload',
      }),
      {
        now: () => 10_000,
        warn,
        onError,
        onDelivered,
      }
    )
    const events = [createRuntimeEvent({ sourceEventId: 'native_1:0:0' })]
    await outbox.enqueue(runtimeEventsKey('rtobs_1', events), 'agex_1', {
      kind: 'runtime-events',
      body: { observerId: 'rtobs_1', events },
    })

    await outbox.flush()

    expect(outbox.depth).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      'dropping outbox entry re:rtobs_1:native_1:0:0: HTTP 400: invalid payload'
    )
    expect(onError).toHaveBeenCalledWith('HTTP 400: invalid payload')
    expect(onDelivered).not.toHaveBeenCalled()
    expect(await readFile(file, 'utf8')).toBe('')
  })

  it('blocks later ops for a retrying execution while delivering other executions', async () => {
    let now = 10_000
    const deliveredKeys: string[] = []
    const deliver = vi.fn(async (op: QueuedOp): Promise<Delivery> => {
      if (op.key === 're:rtobs_1:e1' && op.attempts === 0) {
        return { ok: false, retry: true, message: 'HTTP 503' }
      }
      deliveredKeys.push(op.key)
      return { ok: true }
    })
    const outbox = new Outbox(file, deliver, {
      now: () => now,
      warn: vi.fn(),
      onError: vi.fn(),
      onDelivered: vi.fn(),
    })

    await outbox.enqueue('re:rtobs_1:e1', 'agex_1', {
      kind: 'runtime-events',
      body: {
        observerId: 'rtobs_1',
        events: [createRuntimeEvent({ sourceEventId: 'e1' })],
      },
    })
    await outbox.enqueue('re:rtobs_1:e2', 'agex_1', {
      kind: 'runtime-events',
      body: {
        observerId: 'rtobs_1',
        events: [createRuntimeEvent({ sourceEventId: 'e2' })],
      },
    })
    await outbox.enqueue('re:rtobs_2:e3', 'agex_2', {
      kind: 'runtime-events',
      body: {
        observerId: 'rtobs_2',
        events: [createRuntimeEvent({ sourceEventId: 'e3' })],
      },
    })

    await outbox.flush()
    expect(deliver).toHaveBeenCalledTimes(2)
    expect(deliveredKeys).toEqual(['re:rtobs_2:e3'])
    expect(outbox.depth).toBe(2)

    now += 1000
    await outbox.flush()
    expect(deliver).toHaveBeenCalledTimes(4)
    expect(deliveredKeys).toEqual([
      're:rtobs_2:e3',
      're:rtobs_1:e1',
      're:rtobs_1:e2',
    ])
    expect(outbox.depth).toBe(0)
  })

  it('drops ops older than 24 hours with a warning', async () => {
    let now = 10_000
    const warn = vi.fn()
    const deliver = vi.fn<(_op: QueuedOp) => Promise<Delivery>>()
    const outbox = new Outbox(file, deliver, {
      now: () => now,
      warn,
      onError: vi.fn(),
      onDelivered: vi.fn(),
    })

    await outbox.enqueue('re:rtobs_1:e1', 'agex_1', {
      kind: 'runtime-events',
      body: {
        observerId: 'rtobs_1',
        events: [createRuntimeEvent({ sourceEventId: 'e1' })],
      },
    })
    now += OUTBOX_MAX_AGE_MS + 1

    await outbox.flush()

    expect(deliver).not.toHaveBeenCalled()
    expect(outbox.depth).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      'dropping outbox entry re:rtobs_1:e1 older than 24 h'
    )
  })

  it('expires unresolved offline Rex operations after 7 days but retains resolved ones', async () => {
    let now = 10_000
    const warn = vi.fn()
    const deliver = vi.fn(async (): Promise<Delivery> => ({
      ok: false,
      retry: true,
      message: 'unavailable',
    }))
    const outbox = new Outbox(file, deliver, {
      now: () => now,
      warn,
      onError: vi.fn(),
      onDelivered: vi.fn(),
    })
    await outbox.enqueue('rex:offline:terminal', 'offline-123', {
      kind: 'runtime-update',
      body: { runtimeStatus: 'exited' },
    })
    await outbox.enqueue('rex:resolved:terminal', 'agex_123', {
      kind: 'runtime-update',
      body: { runtimeStatus: 'exited' },
    })

    now += OFFLINE_REX_MAX_AGE_MS
    await outbox.flush()
    expect(outbox.depth).toBe(2)
    expect(warn).not.toHaveBeenCalled()

    now += 1
    await outbox.flush()
    expect(outbox.depth).toBe(1)
    expect(warn).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalledWith(
      'dropping outbox entry rex:offline:terminal older than 7 days'
    )
    const persisted = await readFile(file, 'utf8')
    expect(persisted).toContain('rex:resolved:terminal')
    expect(persisted).not.toContain('rex:offline:terminal')
  })

  it('flushes operations enqueued while an earlier flush pass is already in flight', async () => {
    const deliveredKeys: string[] = []
    let releaseFirst!: () => void
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    let firstStarted!: () => void
    const onFirstStarted = new Promise<void>((resolve) => {
      firstStarted = resolve
    })
    const outbox = new Outbox(
      file,
      async (op) => {
        if (op.key === 'ru:agex_1:starting') {
          firstStarted()
          await firstBlocked
        }
        deliveredKeys.push(op.key)
        return { ok: true }
      },
      {
        now: () => 10_000,
        warn: vi.fn(),
        onError: vi.fn(),
        onDelivered: vi.fn(),
      }
    )

    await outbox.enqueue('ru:agex_1:starting', 'agex_1', {
      kind: 'runtime-update',
      body: { runtimeStatus: 'starting' },
    })
    const firstFlush = outbox.flush()
    await onFirstStarted

    await outbox.enqueue('ru:agex_1:exited', 'agex_1', {
      kind: 'runtime-update',
      body: { runtimeStatus: 'exited' },
    })
    const secondFlush = outbox.flush()
    releaseFirst()
    await Promise.all([firstFlush, secondFlush])

    expect(deliveredKeys).toEqual(['ru:agex_1:starting', 'ru:agex_1:exited'])
    expect(outbox.depth).toBe(0)
  })
})
