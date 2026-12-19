import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Outbox, type QueuedOp } from '../daemon/outbox.js'
import { RexForwarder } from './rex-forwarder.js'
import {
  RexServerRestarted,
  type RexBlock,
  type RexProcess,
  type RexEvent,
} from './rex-client.js'

const ref = 'block:1111-2222'
const other = 'block:3333-4444'
const terminal = 'com.superlogical.terminal'
const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})

async function setup(label = 'agex_example') {
  const dir = await mkdtemp(join(tmpdir(), 'rex-forwarder-'))
  dirs.push(dir)
  const file = join(dir, 'outbox.jsonl')
  let blocks: RexBlock[] = [{ block_id: ref, label, creator_name: terminal }]
  let processInfo: RexProcess = { child: { pid: 123 }, last_exit: null }
  const sent: QueuedOp[] = []
  const outbox = new Outbox(
    file,
    async (op) => {
      sent.push(op)
      return { ok: true }
    },
    {
      now: Date.now,
      warn: vi.fn(),
      onError: vi.fn(),
      onDelivered: vi.fn(),
    }
  )
  const client = {
    version: vi.fn(async () => ({ rex_version: '1.0.1', api_revision: 31 })),
    server: vi.fn(async () => ({
      rex_version: '1.0.1',
      api_revision: 31,
      instance_id: 'one',
    })),
    list: vi.fn(async () => blocks),
    inspect: vi.fn(async (id: string) =>
      blocks.find((block) => block.block_id === id)!
    ),
    process: vi.fn(async () => processInfo),
    close: vi.fn(async () => {}),
    events: vi.fn(async function* (
      _signal: AbortSignal
    ): AsyncGenerator<RexEvent> {}),
  }
  const options = {
    client,
    outbox,
    machineId: 'machine',
    now: () => 1_800_000_000_123,
    stateFile: join(dir, 'state.json'),
    log: vi.fn(),
    retryMs: 10,
  }
  const forwarder = new RexForwarder(options)
  const queued = async () =>
    (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as QueuedOp)
  return {
    forwarder,
    client,
    outbox,
    sent,
    queued,
    options,
    file,
    setBlocks: (value: RexBlock[]) => {
      blocks = value
    },
    setProcess: (value: RexProcess) => {
      processInfo = value
    },
  }
}

describe('Rex forwarder', () => {
  it('adopts by label, ignores other blocks, and queues runtime-only activity and one exit', async () => {
    const s = await setup()
    s.setBlocks([
      { block_id: ref, label: 'agex_example', creator_name: terminal },
      { block_id: other, label: 'shell', creator_name: terminal },
    ])
    await s.forwarder.reconcile()
    expect(s.client.process).toHaveBeenCalledTimes(1)
    await s.forwarder.event({
      type: 'status',
      ref,
      status: {
        state: 'blocked',
        kind: 'permission',
        progress: 20,
        id: 'build',
        app: 'cargo',
      },
    })
    await s.forwarder.event({
      type: 'exit',
      ref,
      exit: { exit_code: 3, error: 'exit status 3' },
    })
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 3 } })
    await s.forwarder.reconcile()
    const queued = await s.queued()
    expect(queued.map((op) => op.body)).toEqual([
      expect.objectContaining({
        provider: 'rex',
        runtimeStatus: 'running',
        pid: 123,
        threadRef: ref,
      }),
      { heartbeat: true },
      {
        metadata: {
          rexProgramStatus: {
            state: 'blocked',
            kind: 'permission',
            progress: 20,
            id: 'build',
            app: 'cargo',
            occurredAt: expect.any(String),
          },
        },
      },
      expect.objectContaining({
        runtimeStatus: 'exited',
        exitedAt: 1_800_000_000,
        exitCode: 3,
        terminationReason: 'exit status 3',
        metadata: { rexRef: ref, rexExitedAt: '2027-01-15T08:00:00.123Z' },
      }),
    ])
    expect(s.client.close).toHaveBeenCalledTimes(1)
    await s.outbox.flush()
    expect(s.sent).toHaveLength(4)
  })

  it('adopts a hook registration and recovers a missed exit from process.last_exit', async () => {
    const s = await setup('user terminal')
    await s.forwarder.register(ref, 'agex_registered')
    await s.forwarder.reconcile()
    s.setProcess({ last_exit: { exit_code: -1, error: 'signal: killed' } })
    await s.forwarder.reconcile()
    expect(await s.queued()).toContainEqual(
      expect.objectContaining({
        executionId: 'agex_registered',
        body: expect.objectContaining({
          exitedAt: 1_800_000_000,
          exitCode: -1,
          signal: 'killed',
        }),
      })
    )
    expect(s.client.close).not.toHaveBeenCalled()
  })

  it('remembers the original child across daemon restarts and marks a restored shell lost', async () => {
    const s = await setup('offline-forwarder-test')
    await s.forwarder.reconcile()
    s.setProcess({ child: { pid: 456 }, last_exit: null })
    const restarted = new RexForwarder(s.options)
    await restarted.reconcile()
    expect(await s.queued()).toContainEqual(
      expect.objectContaining({
        body: expect.objectContaining({
          runtimeStatus: 'lost',
          terminationReason: 'Rex child PID changed',
        }),
      })
    )
  })

  it('marks tracked workers lost when the server goes away', async () => {
    const s = await setup()
    s.client.events.mockImplementation(async function* () {
      throw new RexServerRestarted('server went away')
    })
    const task = s.forwarder.start()
    await vi.waitFor(async () =>
      expect(await s.queued()).toContainEqual(
        expect.objectContaining({
          body: expect.objectContaining({
            runtimeStatus: 'lost',
            terminationReason: 'Rex server restarted',
          }),
        })
      )
    )
    await s.forwarder.stop()
    await task
  })

  it('does not send an exit when Rex is unreachable and refuses unsupported versions', async () => {
    const s = await setup()
    s.client.list.mockRejectedValue(new Error('unreachable'))
    void s.forwarder.start()
    await vi.waitFor(() => expect(s.forwarder.facts?.healthy).toBe(false))
    await s.forwarder.stop()
    expect(s.outbox.depth).toBe(0)
    const unsupported = await setup()
    unsupported.client.server.mockResolvedValue({
      rex_version: '1.1.0',
      api_revision: 32,
      instance_id: 'one',
    })
    await unsupported.forwarder.start()
    expect(unsupported.forwarder.facts?.healthy).toBe(false)
    expect(unsupported.client.list).not.toHaveBeenCalled()
  })

  it('retains a terminal rejection in the outbox rejection log', async () => {
    const s = await setup()
    await s.forwarder.reconcile()
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    const outbox = new Outbox(
      s.file,
      async (op) =>
        op.key.endsWith(':terminal')
          ? {
              ok: false,
              retry: false,
              message: 'projects/runtime-status-terminal: ended',
            }
          : { ok: true },
      {
        now: Date.now,
        warn: vi.fn(),
        onError: vi.fn(),
        onDelivered: vi.fn(),
      }
    )
    await outbox.load()
    await outbox.flush()
    expect(await readFile(s.file + '.rejected.jsonl', 'utf8')).toContain(
      'runtime-status-terminal'
    )
    expect(outbox.depth).toBe(0)
  })
})
