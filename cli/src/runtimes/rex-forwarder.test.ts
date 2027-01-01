import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Outbox, type QueuedOp } from '../daemon/outbox.js'
import type {
  RuntimeAdmission,
  RuntimeAdmissionTracker,
} from '../daemon/admission-board.js'
import { RexForwarder, type RexTerminal } from './rex-forwarder.js'
import {
  readLaunchRecord,
  writeLaunchRecord,
} from '../daemon/launch/launch-record.js'
import type { AgentSessionStatus, ExecutionReport } from '@876/projects'
import type { LaunchTapContext } from '../daemon/launch-tap.js'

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
    endedOutput: vi.fn(async () => ''),
    terminalOutput: vi.fn(async function* (
      _ref: string,
      signal: AbortSignal
    ): AsyncGenerator<{ bytes: Buffer; exitCode?: number }> {
      if (!signal.aborted)
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
    }),
    events: vi.fn(async function* (
      signal: AbortSignal
    ): AsyncGenerator<RexEvent> {
      if (!signal.aborted)
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
    }),
  }
  const options = {
    client,
    outbox,
    machineId: 'machine',
    now: () => 1_800_000_000_123,
    bootTimeMs: vi.fn(async () => 1_799_999_000_000),
    stateFile: join(dir, 'state.json'),
    // The fake clock never moves; the short-life rule has its own test.
    failedLaunchMs: 0,
    log: vi.fn(),
    onTerminal: vi.fn(
      async (_executionId: string, _terminal: RexTerminal) => {}
    ),
    admission: undefined as RuntimeAdmissionTracker | undefined,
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
    dir,
  }
}

const launchMetadata = {
  key: 'agex_example',
  runId: 'run_1',
  parentExecutionId: 'agex_parent',
  briefId: 'brief_1',
  memoryMb: 1500,
  after: [],
  join: false,
  accountRef: 'codex_rex',
  harness: 'codex',
  model: 'gpt-6.2-sol',
}

function admissionTracker() {
  const claim = vi.fn(
    async (
      input: Parameters<RuntimeAdmissionTracker['claim']>[0]
    ): Promise<RuntimeAdmission | null> => ({
      key: input.key,
      leaseId: 'lease_1',
      verdict: { kind: 'granted', leaseId: 'lease_1' },
      active: true,
    })
  )
  const acknowledge = vi.fn(
    async (
      _key: string,
      _leaseId: string,
      _pid: number,
      _startTime?: string
    ) => {}
  )
  const finish = vi.fn(
    async (
      _key: string,
      _leaseId: string | null,
      _exitClass: Parameters<RuntimeAdmissionTracker['finish']>[2],
      _summary: string | null
    ) => {}
  )
  return { claim, acknowledge, finish } satisfies RuntimeAdmissionTracker
}

async function connect(forwarder: RexForwarder) {
  void forwarder.start()
  await vi.waitFor(() => expect(forwarder.facts?.healthy).toBe(true))
  await forwarder.stop()
}

describe('Rex forwarder', () => {
  it('records leftover processes in the terminal metadata for a recipe block', async () => {
    const s = await setup()
    const leftovers = [{ pid: 900, name: 'node', args: ['node', 'dev.js'] }]
    const sweep = vi.fn(async () => leftovers)
    const forwarder = new RexForwarder({ ...s.options, sweepLeftovers: sweep })
    await forwarder.recordLaunch(ref, 'agex_example', 123)
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect(sweep).toHaveBeenCalledExactlyOnceWith(123, expect.any(Number))
    expect((await s.queued())[1].body).toHaveProperty(
      'metadata.leftoverProcesses',
      leftovers
    )
    expect(s.options.log).toHaveBeenCalledWith(
      'stopped leftover processes for agex_example: node (pid 900)'
    )
  })

  // Regression: PROJ-1500, a failed worker was recorded as "exit status 1".
  const codexRefusal = [
    '{"type":"thread.started","thread_id":"t"}',
    JSON.stringify({
      type: 'error',
      message:
        '{"detail":"The \'gpt-6.2-sol\' model is not supported when using Codex with a ChatGPT account."}',
    }),
  ].join('\n')
  const modelMessage =
    "The 'gpt-6.2-sol' model is not supported when using Codex with a ChatGPT account."
  const startupFailed = (endDetail: string) => ({
    runtimeStatus: 'startup_failed',
    endReason: 'startup-failed',
    endDetail,
    exitCode: 1,
  })

  it.each([
    [
      'by the message of its tool',
      2,
      async () => codexRefusal,
      startupFailed(modelMessage),
    ],
    [
      'by its last plain line',
      2,
      async () => 'Starting\nNot signed in.\n',
      startupFailed('Not signed in.'),
    ],
    [
      'by why its output could not be read',
      2,
      async () => {
        throw new Error('block not found')
      },
      startupFailed(
        'Exited with code 1. Its output could not be read: block not found'
      ),
    ],
    [
      'without the key it printed',
      2,
      async () => 'Key sk-proj-abcdefghijklmnop was rejected\n',
      startupFailed('Key [redacted] was rejected'),
    ],
    [
      'by the message of its tool after a minute',
      60,
      async () => codexRefusal,
      {
        runtimeStatus: 'exited',
        terminationReason: `Exited with code 1: ${modelMessage}`,
      },
    ],
  ])('explains a failed worker %s', async (_case, seconds, output, body) => {
    const s = await setup()
    s.client.endedOutput.mockImplementation(async () => {
      if (s.client.close.mock.calls.length) throw new Error('block closed')
      return output()
    })
    let clock = s.options.now()
    const forwarder = new RexForwarder({
      ...s.options,
      now: () => clock,
      failedLaunchMs: undefined,
      api: { reports: async () => [] } as never,
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123)
    clock += seconds * 1000
    await forwarder.event({
      type: 'exit',
      ref,
      exit: { exit_code: 1, error: 'exit status 1' },
    })
    const sent = (await s.queued())[1].body
    expect(sent).toMatchObject(body)
    expect(JSON.stringify([sent, s.options.onTerminal.mock.calls])).not.toMatch(
      /exit status|sk-proj/
    )
    if (seconds === 60) {
      expect(sent).not.toHaveProperty('endReason')
      // The server refuses a detail without a reason.
      expect(sent).not.toHaveProperty('endDetail')
      expect(s.options.onTerminal).toHaveBeenCalledWith(
        'agex_example',
        expect.objectContaining({ outputTail: codexRefusal })
      )
    }
  })

  it.each([
    ['that filed its report', 1, [{ kind: 'implementation', status: 'final' }]],
    ['with exit code 0', 0, []],
  ])(
    'takes no failure text from the output of a worker %s',
    async (_case, exitCode, reports) => {
      const s = await setup()
      s.client.endedOutput.mockResolvedValue('error: usage limit reached\n')
      const forwarder = new RexForwarder({
        ...s.options,
        api: { reports: async () => reports } as never,
      })
      await forwarder.recordLaunch(ref, 'agex_example', 123)
      await forwarder.event({
        type: 'exit',
        ref,
        exit: { exit_code: exitCode },
      })
      const sent = (await s.queued())[1].body
      expect(sent).toMatchObject({ runtimeStatus: 'exited', exitCode })
      expect(sent).not.toHaveProperty('endDetail')
      expect(s.options.onTerminal).toHaveBeenCalledWith(
        'agex_example',
        expect.objectContaining({ outputTail: '' })
      )
    }
  )

  it('gives no output as the cause when a worker ends at once with code 0', async () => {
    const s = await setup()
    s.client.endedOutput.mockResolvedValue('done\n')
    const forwarder = new RexForwarder({
      ...s.options,
      failedLaunchMs: undefined,
      api: { reports: async () => [] } as never,
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123)
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect((await s.queued())[1].body).toMatchObject({
      ...startupFailed('Exited with code 0 without a report.'),
      exitCode: 0,
    })
  })

  // Regression: PROJ-1574, a failed read of the reports counted as no report.
  describe('while the reports of a worker cannot be read', () => {
    async function endedWorker(reports: () => Promise<unknown>) {
      const s = await setup()
      s.client.endedOutput.mockResolvedValue("You've hit your usage limit.\n")
      let clock = s.options.now()
      const forwarder = new RexForwarder({
        ...s.options,
        now: () => clock,
        failedLaunchMs: undefined,
        reportPollMs: 5,
        api: { reports } as never,
      })
      await forwarder.recordLaunch(ref, 'agex_example', 123)
      await forwarder.event({ type: 'exit', ref, exit: { exit_code: 1 } })
      return { s, forwarder, pass: (ms: number) => (clock += ms) }
    }

    it('decides the end once they can be read', async () => {
      const reports = vi
        .fn<() => Promise<unknown>>()
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue([{ kind: 'implementation', status: 'final' }])
      const { s, forwarder } = await endedWorker(reports)
      expect(await s.queued()).toHaveLength(1)
      expect(s.client.close).not.toHaveBeenCalled()
      await vi.waitFor(() => expect(s.options.onTerminal).toHaveBeenCalled())
      expect((await s.queued())[1].body).toMatchObject({
        runtimeStatus: 'exited',
        exitCode: 1,
      })
      expect(s.options.onTerminal).toHaveBeenCalledExactlyOnceWith(
        'agex_example',
        expect.objectContaining({ outputTail: '', report: 'filed' })
      )
      await forwarder.stop()
    })

    it('records the end as unknown after the wait, also of a block that is gone', async () => {
      const { s, forwarder, pass } = await endedWorker(async () => null)
      s.setBlocks([])
      await forwarder.reconcile()
      expect(await s.queued()).toHaveLength(1)
      pass(30_000)
      await vi.waitFor(() => expect(s.options.onTerminal).toHaveBeenCalled())
      expect((await s.queued())[1].body).toMatchObject({
        runtimeStatus: 'exited',
        exitCode: 1,
        terminationReason:
          'Exited with code 1. Its reports could not be read, so whether it filed one is unknown.',
      })
      // Projects refuses a detail without a reason.
      expect((await s.queued())[1].body).not.toHaveProperty('endDetail')
      expect((await s.queued())[1].body).not.toHaveProperty('endReason')
      expect(s.options.onTerminal).toHaveBeenCalledExactlyOnceWith(
        'agex_example',
        expect.objectContaining({
          outputTail: '',
          report: 'unreadable',
          startup: false,
          lost: false,
        })
      )
      await forwarder.stop()
    })
  })

  // Regression: PROJ-1579, each renewal of the stream showed Rex as unhealthy.
  it('stays healthy and connects at once when the event stream is renewed', async () => {
    const s = await setup()
    s.options.retryMs = 60_000
    const waiting = s.client.events.getMockImplementation()!
    s.client.events.mockImplementationOnce(async function* () {})
    const health: Array<boolean | undefined> = []
    s.client.version.mockImplementation(async () => {
      health.push(s.forwarder.facts?.healthy)
      return { rex_version: '1.0.1', api_revision: 31 }
    })
    void s.forwarder.start()
    await vi.waitFor(() => expect(s.client.events).toHaveBeenCalledTimes(2))
    expect(health).toEqual([undefined, true])
    expect(s.forwarder.facts?.healthy).toBe(true)
    expect(waiting).toBeDefined()
    await s.forwarder.stop()
  })

  // Regression: PROJ-1578, a full disk was taken for a block that had closed.
  it('logs a fault of an event once, and none of a block that is gone', async () => {
    const s = await setup()
    const gone = Object.assign(new Error('rex failed'), { code: 1, cmd: 'rex' })
    const full = Object.assign(new Error('no space left'), { code: 'ENOSPC' })
    s.client.inspect
      .mockRejectedValueOnce(gone)
      .mockRejectedValueOnce(full)
      .mockRejectedValueOnce(full)
    s.client.events.mockImplementationOnce(async function* (signal) {
      yield { type: 'created', ref: other }
      yield { type: 'created', ref }
      yield { type: 'created', ref }
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true })
      )
    })
    void s.forwarder.start()
    await vi.waitFor(() => expect(s.client.inspect).toHaveBeenCalledTimes(3))
    await s.forwarder.stop()
    expect(s.options.log.mock.calls.flat()).toEqual([
      `Rex event created of ${ref} failed: Error: no space left`,
    ])
  })

  it('omits leftoverProcesses when nothing was left', async () => {
    const s = await setup()
    const forwarder = new RexForwarder({
      ...s.options,
      sweepLeftovers: vi.fn(async () => []),
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123)
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect((await s.queued())[1].body).not.toHaveProperty(
      'metadata.leftoverProcesses'
    )
  })

  it('never sweeps a block adopted from a user terminal', async () => {
    const s = await setup('shell')
    const sweep = vi.fn(async () => [{ pid: 900, name: 'node' }])
    const forwarder = new RexForwarder({ ...s.options, sweepLeftovers: sweep })
    s.setProcess({ child: { pid: 123 }, last_exit: null })
    await forwarder.register(ref, 'agex_example')
    await forwarder.reconcile(false)
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect((await s.queued()).at(-1)!.body).toMatchObject({
      runtimeStatus: 'exited',
    })
    expect(sweep).not.toHaveBeenCalled()
    expect((await s.queued()).at(-1)!.body).not.toHaveProperty(
      'metadata.leftoverProcesses'
    )
  })

  it('takes an advisory admission slot on launch and releases it on terminal', async () => {
    const s = await setup()
    const admission = admissionTracker()
    s.options.admission = admission

    await s.forwarder.recordLaunch(
      ref,
      'agex_example',
      123,
      undefined,
      launchMetadata
    )
    await s.outbox.flush()
    expect(admission.claim).toHaveBeenCalledWith({
      key: 'agex_example',
      runId: 'run_1',
      parentExecutionId: 'agex_parent',
      briefId: 'brief_1',
      memoryMb: 1500,
      after: [],
      join: false,
      accountRef: 'codex_rex',
    })
    expect(admission.acknowledge).toHaveBeenCalledWith(
      'agex_example',
      'lease_1',
      123
    )
    expect(s.sent[0]!.body).toMatchObject({
      provider: 'rex',
      runtimeStatus: 'running',
      harness: 'codex',
      model: 'gpt-6.2-sol',
      metadata: { memoryMb: 1500 },
    })
    expect(s.forwarder.runningCount()).toBe(1)

    await s.forwarder.event({
      type: 'exit',
      ref,
      exit: { exit_code: 0 },
    })
    await s.outbox.flush()
    expect(admission.finish).toHaveBeenCalledWith(
      'agex_example',
      'lease_1',
      'completed',
      expect.any(String)
    )
    expect(s.forwarder.runningCount()).toBe(0)
  })

  it('never blocks launch when admission is refused or throws', async () => {
    const s = await setup()
    const admission = admissionTracker()
    admission.claim.mockResolvedValueOnce({
      key: 'agex_example',
      leaseId: null,
      verdict: {
        kind: 'wait',
        code: 'MACHINE_AT_CAPACITY',
        detail: 'no slot',
      },
      active: true,
    })
    admission.finish.mockRejectedValueOnce(new Error('board down'))
    s.options.admission = admission
    await s.forwarder.recordLaunch(
      ref,
      'agex_example',
      123,
      undefined,
      launchMetadata
    )
    await s.outbox.flush()
    expect(s.forwarder.runningCount()).toBe(1)
    expect(s.sent[0]!.body).toMatchObject({ runtimeStatus: 'running' })

    await s.forwarder.event({
      type: 'exit',
      ref,
      exit: { exit_code: 1 },
    })
    expect(s.forwarder.runningCount()).toBe(0)
  })

  it('still launches when the admission tracker itself rejects', async () => {
    const s = await setup()
    const admission = admissionTracker()
    admission.claim.mockRejectedValueOnce(new Error('board unavailable'))
    s.options.admission = admission
    await s.forwarder.recordLaunch(ref, 'agex_example', 123)
    await s.outbox.flush()
    expect(s.sent[0]!.body).toMatchObject({ runtimeStatus: 'running' })
    expect(s.forwarder.runningCount()).toBe(1)
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
  })

  it('records admission when the forwarder observed the block before recordLaunch', async () => {
    const s = await setup()
    const admission = admissionTracker()
    s.options.admission = admission
    await s.forwarder.reconcile(false)
    expect(admission.claim).not.toHaveBeenCalled()

    await s.forwarder.recordLaunch(
      ref,
      'agex_example',
      123,
      undefined,
      launchMetadata
    )
    expect(admission.claim).toHaveBeenCalledTimes(1)
    expect(admission.acknowledge).toHaveBeenCalledWith(
      'agex_example',
      'lease_1',
      123
    )
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect(admission.finish).toHaveBeenCalledWith(
      'agex_example',
      'lease_1',
      'completed',
      expect.any(String)
    )
  })

  it('keeps workers without a deadline running', async () => {
    const s = await setup()
    await s.forwarder.recordLaunch(ref, 'agex_example', 123)
    s.options.now = () => 1_900_000_000_000
    await s.forwarder.reconcile(false)
    expect(s.client.close).not.toHaveBeenCalled()
    expect((await s.queued())[0].body).not.toHaveProperty('metadata.deadlineAt')
  })

  it('waits for launch metadata before adopting a registered Rex block', async () => {
    const s = await setup()
    const delegations = new Map([['agex_example', { metadataRecorded: false }]])
    const forwarder = new RexForwarder({ ...s.options, delegations })

    await forwarder.reconcile(false)
    expect(s.client.process).not.toHaveBeenCalled()
    expect(s.sent).toEqual([])

    delegations.set('agex_example', { metadataRecorded: true })
    await forwarder.reconcile(false)
    expect(s.client.process).toHaveBeenCalledWith(ref)
  })

  it('stops at the deadline, records the reason and releases credentials once', async () => {
    const s = await setup()
    const deadline = s.options.now() + 1000
    await s.forwarder.recordLaunch(ref, 'agex_example', 123, deadline)
    expect((await s.queued())[0].body).toHaveProperty(
      'metadata.deadlineAt',
      new Date(deadline).toISOString()
    )
    s.options.now = () => deadline - 1
    await s.forwarder.reconcile(false)
    expect(s.client.close).not.toHaveBeenCalled()
    s.options.now = () => deadline
    await s.forwarder.reconcile(false)
    await s.forwarder.reconcile(false)
    expect(s.client.close).toHaveBeenCalledExactlyOnceWith(ref)
    expect(s.options.onTerminal).toHaveBeenCalledExactlyOnceWith(
      'agex_example',
      expect.objectContaining({ stopReason: 'max-runtime', lost: false })
    )
    expect((await s.queued())[1].body).toMatchObject({
      runtimeStatus: 'exited',
      terminationReason: 'max-runtime',
    })
  })

  it('records an exit observed before the deadline as a normal exit', async () => {
    const s = await setup()
    const deadline = s.options.now() + 1000
    await s.forwarder.recordLaunch(ref, 'agex_example', 123, deadline)
    s.setProcess({ last_exit: { exit_code: 0 } })
    s.options.now = () => deadline
    await s.forwarder.reconcile(false)
    expect((await s.queued())[1].body).toMatchObject({
      runtimeStatus: 'exited',
      exitCode: 0,
    })
    expect((await s.queued())[1].body).not.toHaveProperty('terminationReason')
    expect(s.client.close).toHaveBeenCalledTimes(1)
  })

  it('restores a deadline from disk after the daemon restarts', async () => {
    const s = await setup()
    const deadline = s.options.now() + 1000
    await s.forwarder.recordLaunch(ref, 'agex_example', 123, deadline)
    const restored = new RexForwarder(s.options)
    await restored.reconcile(false)
    expect(s.client.close).not.toHaveBeenCalled()
    s.options.now = () => deadline
    await restored.reconcile(false)
    expect(s.client.close).toHaveBeenCalledExactlyOnceWith(ref)
    expect((await s.queued())[1].body).toHaveProperty(
      'terminationReason',
      'max-runtime'
    )
  })

  it('inherits the first launch deadline after an earlier attempt disappears', async () => {
    const s = await setup()
    const deadline = s.options.now() + 1000
    await s.forwarder.recordLaunch(ref, 'agex_example', 123, deadline)
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 1 } })
    s.setBlocks([])
    await s.forwarder.reconcile(false)
    const restored = new RexForwarder(s.options)
    s.options.now = () => deadline - 100
    s.setBlocks([
      { block_id: other, label: 'agex_example#2', creator_name: terminal },
    ])
    await restored.reconcile(false)
    expect((await s.queued())[2].body).toHaveProperty(
      'metadata.deadlineAt',
      new Date(deadline).toISOString()
    )
    expect(s.client.close).not.toHaveBeenCalledWith(other)
    s.options.now = () => deadline
    await restored.reconcile(false)
    expect(s.client.close).toHaveBeenCalledWith(other)
    expect((await s.queued())[3].body).toMatchObject({
      terminationReason: 'max-runtime',
      metadata: { rexAttempt: 2 },
    })
  })

  it('adds the launch deadline when a created event arrived first', async () => {
    const s = await setup()
    await s.forwarder.event({ type: 'created', ref })
    const deadline = s.options.now() + 1000
    await s.forwarder.recordLaunch(ref, 'agex_example', 123, deadline)
    expect(await s.queued()).toHaveLength(1)
    expect((await s.queued())[0].body).toHaveProperty(
      'metadata.deadlineAt',
      new Date(deadline).toISOString()
    )
  })

  it('cancels a running attempt by its base Execution ID and settles credentials', async () => {
    const s = await setup('agex_example#2')
    await s.forwarder.reconcile(false)
    expect(await s.forwarder.cancel('agex_example', 'stop work')).toBe(true)
    expect(s.client.close).toHaveBeenCalledExactlyOnceWith(ref)
    expect(s.options.onTerminal).toHaveBeenCalledExactlyOnceWith(
      'agex_example',
      expect.objectContaining({ stopReason: 'cancelled', lost: false })
    )
    expect(await s.queued()).toHaveLength(2)
    expect((await s.queued())[1]).toMatchObject({
      executionId: 'agex_example',
      body: {
        provider: 'rex',
        runtimeStatus: 'exited',
        terminationReason: 'cancelled',
        exitedAt: 1_800_000_000,
        metadata: { rexRef: ref, rexAttempt: 2, cancelReason: 'stop work' },
      },
    })
    const restored = new RexForwarder(s.options)
    expect(await restored.cancel('agex_example')).toBe(false)
  })

  it('returns false for an unknown Execution and an already terminal worker', async () => {
    const s = await setup()
    await s.forwarder.reconcile(false)
    expect(await s.forwarder.cancel('agex_unknown')).toBe(false)
    expect(s.client.close).not.toHaveBeenCalled()
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect(await s.forwarder.cancel('agex_example')).toBe(false)
    expect(s.client.close).toHaveBeenCalledTimes(1)
    expect(await s.queued()).toHaveLength(2)
  })

  it('logs a failed close and still settles the worker as cancelled', async () => {
    const s = await setup()
    await s.forwarder.reconcile(false)
    s.client.close.mockRejectedValueOnce(new Error('close failed'))
    expect(await s.forwarder.cancel('agex_example')).toBe(true)
    expect(s.options.log).toHaveBeenCalledWith(
      expect.stringContaining('close failed')
    )
    expect(s.options.onTerminal).toHaveBeenCalledExactlyOnceWith(
      'agex_example',
      expect.objectContaining({ stopReason: 'cancelled', lost: false })
    )
    expect((await s.queued())[1].body).toMatchObject({
      runtimeStatus: 'exited',
      terminationReason: 'cancelled',
    })
    expect((await s.queued())[1].body).not.toHaveProperty(
      'metadata.cancelReason'
    )
  })

  it('ignores a late exit after cancellation', async () => {
    const s = await setup()
    await s.forwarder.reconcile(false)
    await s.forwarder.cancel('agex_example')
    await s.forwarder.event({ type: 'exit', ref, exit: { exit_code: 3 } })
    await s.forwarder.event({ type: 'closed', ref })
    expect(await s.queued()).toHaveLength(2)
    expect(s.client.close).toHaveBeenCalledTimes(1)
    expect(s.options.onTerminal).toHaveBeenCalledTimes(1)
  })

  it('persists the launched PID and never adopts a restored shell as that worker', async () => {
    const s = await setup()
    await s.forwarder.recordLaunch(ref, 'agex_example', 123)
    const restarted = new RexForwarder(s.options)
    s.setProcess({ child: { pid: 456 }, last_exit: null })
    await restarted.reconcile(false)
    expect((await s.queued()).map((op) => op.body)).toEqual([
      expect.objectContaining({
        provider: 'rex',
        authority: 'projects',
        runtimeStatus: 'running',
        threadRef: ref,
        pid: 123,
      }),
      expect.objectContaining({
        provider: 'rex',
        runtimeStatus: 'lost',
        terminationReason:
          'Rex restored a fresh shell; restart with eight76 restart --execution agex_example',
        metadata: { rexRef: ref, rexAttempt: 1 },
      }),
    ])
    await restarted.recordLaunch(ref, 'agex_example', 123)
    expect(await s.queued()).toHaveLength(2)
  })

  it('passes the exit facts to the terminal handler before closing the block', async () => {
    const s = await setup()
    await s.forwarder.reconcile()
    const exit = {
      exit_code: 3,
      error: 'RESOURCE_EXHAUSTED (code 429): Quota reached. Resets in 2h',
    }
    await s.forwarder.event({ type: 'exit', ref, exit })
    expect(s.options.onTerminal).toHaveBeenCalledExactlyOnceWith(
      'agex_example',
      expect.objectContaining({
        exitCode: 3,
        signal: null,
        lost: false,
        outputTail: exit.error,
        terminationReason: exit.error,
      })
    )
    expect(s.client.close).toHaveBeenCalledWith(ref)
  })

  it('maps a suffixed attempt label to the base Execution and closes a restored shell', async () => {
    const s = await setup('agex_example#2')
    await s.forwarder.reconcile()
    expect(
      (await s.queued()).map((op) => ({ id: op.executionId, body: op.body }))
    ).toEqual([
      {
        id: 'agex_example',
        body: expect.objectContaining({
          provider: 'rex',
          authority: 'projects',
          runtimeStatus: 'running',
          metadata: expect.objectContaining({ rexAttempt: 2 }),
        }),
      },
      { id: 'agex_example', body: { heartbeat: true } },
    ])
    s.setProcess({ child: { pid: 456 }, last_exit: null })
    await s.forwarder.reconcile()
    expect((await s.queued()).map((op) => op.body)).toEqual([
      expect.objectContaining({ runtimeStatus: 'running' }),
      { heartbeat: true },
      expect.objectContaining({
        provider: 'rex',
        runtimeStatus: 'lost',
        terminationReason:
          'Rex restored a fresh shell; restart with eight76 restart --execution agex_example',
        metadata: { rexRef: ref, rexAttempt: 2 },
      }),
    ])
    expect(s.client.close).toHaveBeenCalledWith(ref)
  })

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
        terminationReason: 'Exited with code 3 without an error message.',
        metadata: {
          rexRef: ref,
          rexAttempt: 1,
          rexExitedAt: '2027-01-15T08:00:00.123Z',
        },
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

  it('adopts an orchestrator started by hand in a plain Rex shell block', async () => {
    const s = await setup('shell')
    s.setBlocks([
      { block_id: ref, label: 'shell', creator_name: 'com.superlogical.rex' },
    ])
    // A shell may export REX_BLOCK without the block: prefix.
    await s.forwarder.register(ref.slice('block:'.length), 'agex_orchestrator')
    await s.forwarder.reconcile()
    expect(await s.queued()).toContainEqual(
      expect.objectContaining({ executionId: 'agex_orchestrator' })
    )
  })

  it('still ignores unregistered blocks that Rex terminals did not create', async () => {
    const s = await setup('agex_stray')
    s.setBlocks([
      {
        block_id: ref,
        label: 'agex_stray',
        creator_name: 'com.superlogical.rex',
      },
    ])
    await s.forwarder.reconcile()
    expect(s.client.process).not.toHaveBeenCalled()
  })

  it('re-adopts the same live child after a daemon restart without events', async () => {
    const s = await setup()
    await connect(s.forwarder)
    await s.outbox.flush()
    expect(s.sent).toHaveLength(1)
    await connect(new RexForwarder(s.options))
    expect(s.client.process).toHaveBeenCalledTimes(2)
    expect(await s.queued()).toEqual([])
  })

  it('suppresses duplicate started events for the same block and child', async () => {
    const s = await setup()
    await s.forwarder.event({ type: 'created', ref })
    await s.outbox.flush()
    const restarted = new RexForwarder(s.options)
    await restarted.event({ type: 'created', ref })
    await restarted.event({ type: 'changed', ref })
    expect(s.sent).toHaveLength(1)
    expect(await s.queued()).toEqual([])
  })

  it('remembers the original child across daemon restarts and marks a restored shell lost', async () => {
    const s = await setup('offline-forwarder-test')
    await connect(s.forwarder)
    await s.outbox.flush()
    s.setProcess({ child: { pid: 456 }, last_exit: null })
    const restarted = new RexForwarder(s.options)
    await connect(restarted)
    await restarted.event({ type: 'created', ref })
    expect((await s.queued()).map((op) => op.body)).toEqual([
      {
        provider: 'rex',
        runtimeStatus: 'lost',
        terminationReason:
          'Rex restored a fresh shell; restart with eight76 restart --execution offline-forwarder-test',
        metadata: { rexRef: ref, rexAttempt: 1 },
      },
    ])
  })

  it('marks every tracked worker lost when Rex restarted while the daemon was down', async () => {
    const s = await setup()
    s.setBlocks([
      { block_id: ref, label: 'agex_example', creator_name: terminal },
      { block_id: other, label: 'agex_other', creator_name: terminal },
    ])
    await connect(s.forwarder)
    await s.outbox.flush()
    s.client.server.mockResolvedValue({
      rex_version: '1.0.1',
      api_revision: 31,
      instance_id: 'two',
    })
    s.setBlocks([
      { block_id: ref, label: 'agex_example', creator_name: terminal },
    ])
    // Even a reused PID cannot prove continuity across server instances.
    await connect(new RexForwarder(s.options))
    expect((await s.queued()).map((op) => op.body)).toEqual([
      {
        provider: 'rex',
        runtimeStatus: 'lost',
        terminationReason:
          'Rex server restarted; restart with eight76 restart --execution agex_other',
        metadata: { rexRef: other, rexAttempt: 1 },
      },
      {
        provider: 'rex',
        runtimeStatus: 'lost',
        terminationReason:
          'Rex server restarted; restart with eight76 restart --execution agex_example',
        metadata: { rexRef: ref, rexAttempt: 1 },
      },
    ])
  })

  it.each([
    [1_800_000_001_000, 'Host restarted'],
    [1_799_999_000_000, 'Rex block disappeared'],
  ])(
    'classifies a missing block against boot time %i',
    async (bootTime, detail) => {
      const s = await setup()
      await connect(s.forwarder)
      await s.outbox.flush()
      s.setBlocks([])
      s.options.bootTimeMs.mockResolvedValue(bootTime)
      if (detail === 'Host restarted') {
        s.client.server.mockResolvedValue({
          rex_version: '1.0.1',
          api_revision: 31,
          instance_id: 'two',
        })
      }
      await connect(new RexForwarder(s.options))
      // Projects maps lost runtime status to interrupted Execution status.
      expect((await s.queued()).map((op) => op.body)).toEqual([
        {
          provider: 'rex',
          runtimeStatus: 'lost',
          terminationReason: `${detail}; restart with eight76 restart --execution agex_example`,
          metadata: { rexRef: ref, rexAttempt: 1 },
        },
      ])
    }
  )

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
            terminationReason:
              'Rex server restarted; restart with eight76 restart --execution agex_example',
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

  it('submits the report file when the worker did not file a report', async () => {
    const s = await setup()
    const cwd = join(s.dir, 'work')
    await mkdir(cwd)
    const reportPath = join(cwd, 'report.md')
    await writeFile(reportPath, 'Implemented and checked the change.')
    const reports = vi.fn(async () => [
      {
        id: 'recovery_1',
        kind: 'recovery',
        status: 'final',
        result: 'failed',
      } as ExecutionReport,
    ])
    const forwarder = new RexForwarder({
      ...s.options,
      api: { reports, session: vi.fn(async () => null) },
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123, undefined, {
      cwd,
      reportPath,
      reportFileBefore: null,
    })
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect(reports).toHaveBeenCalledOnce()
    const reportOps = (await s.queued()).filter((op) => op.kind === 'report')
    expect(reportOps).toEqual([
      expect.objectContaining({
        key: 'report:daemon:worker-file:agex_example',
        body: expect.objectContaining({
          kind: 'handoff',
          status: 'final',
          result: 'partial',
          bodyMarkdown: 'Implemented and checked the change.',
        }),
      }),
    ])
  })

  it('skips the report file when a final report already exists', async () => {
    const s = await setup()
    const cwd = join(s.dir, 'work')
    await mkdir(cwd)
    const reportPath = join(cwd, 'report.md')
    await writeFile(reportPath, 'duplicate file report')
    const reports = vi.fn(async () => [
      {
        id: 'report_1',
        kind: 'implementation',
        status: 'final',
        result: 'completed',
      } as ExecutionReport,
    ])
    const forwarder = new RexForwarder({
      ...s.options,
      api: { reports, session: vi.fn(async () => null) },
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123, undefined, {
      cwd,
      reportPath,
      reportFileBefore: null,
    })
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect(reports).toHaveBeenCalledOnce()
    expect((await s.queued()).filter((op) => op.kind === 'report')).toEqual([])
  })

  it('feeds Rex terminal output into the observer tap', async () => {
    const s = await setup()
    const cwd = join(s.dir, 'work')
    await mkdir(cwd)
    const registerObserver = vi.fn(async () => ({ id: 'observer_1' }))
    const tapLines: string[] = []
    const launchTap = (input: LaunchTapContext) => ({
      feed: async (line: string) => {
        tapLines.push(line)
        await input.sink.markObserverRegistered('observer_1')
      },
      feedText: async (chunk: string) => {
        tapLines.push(chunk)
      },
      flushText: async () => {},
      close: async () => {},
      forgetObserver: () => {},
      nativeSessionId: 'thread_1',
    })
    const release = deferred<void>()
    s.client.terminalOutput.mockImplementation(async function* () {
      yield {
        bytes: Buffer.from(
          [
            JSON.stringify({ type: 'thread.started', thread_id: 'thread_1' }),
            JSON.stringify({
              type: 'turn.completed',
              usage: { input_tokens: 10, output_tokens: 2 },
            }),
            '',
          ].join('\n')
        ),
      }
      await release.promise
    })
    const forwarder = new RexForwarder({
      ...s.options,
      homeDir: s.dir,
      launchTap,
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123, undefined, {
      cwd,
      tap: {
        harness: 'codex',
        harnessVersion: '1.0.0',
        organizationId: 'org_1',
        projectId: 'proj_1',
        level: 'lifecycle',
        nativeSessionId: 'thread_1',
      },
      tapRuntime: {
        registerObserver: async () => {
          registerObserver()
          return { id: 'observer_1' }
        },
      },
    })
    release.resolve()
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })
    expect(tapLines.join('')).toContain(
      '{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":2}}'
    )
    expect(registerObserver).not.toHaveBeenCalled()
    expect(await s.queued()).toHaveLength(2)
  })

  it('reads each session that a person runs in one terminal, also before the terminal closes', async () => {
    const s = await setup('my shell')
    const configDir = join(s.dir, 'work-claude')
    const folder = join(configDir, 'projects', 'repo')
    await mkdir(folder, { recursive: true })
    const names = ['one', 'two']
    for (const name of names)
      await writeFile(
        join(folder, `${name}.jsonl`),
        `${JSON.stringify({
          requestId: name,
          timestamp: '2026-12-02T13:46:14Z',
          message: {
            id: `msg_${name}`,
            model: 'claude-opus-5-5',
            usage: { input_tokens: 10, output_tokens: 5 },
          },
        })}\n`
      )
    const ended = new Set<string>()
    const forwarder = new RexForwarder({
      ...s.options,
      homeDir: s.dir,
      api: {
        reports: vi.fn(async () => []),
        session: vi.fn(
          async (id: string) =>
            ({
              id,
              projectId: 'proj_1',
              identity: { model: { value: null } },
              endedAt: ended.has(id) ? '2026-12-02T14:00:00Z' : null,
            }) as unknown as AgentSessionStatus
        ),
        usageTrackingEnabled: vi.fn(async () => true),
      },
    })
    const start = (name: string) =>
      forwarder.register(ref, `agex_${name}`, {
        nativeRef: `claude-code:${name}`,
        configDir,
      })
    await start('one')
    await forwarder.reconcile()
    ended.add('agex_one')
    await start('two')
    await forwarder.reconcile()
    await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })

    const reads = (await s.queued())
      .filter((op) => op.kind === 'usage')
      .map((op) => ({
        executionId: op.executionId,
        ...(op.body as {
          observations: { requestKey: string }[]
          final?: boolean
        }),
      }))
    for (const name of names) {
      const own = reads.filter((read) => read.executionId === `agex_${name}`)
      expect(
        own.flatMap((read) => read.observations.map((row) => row.requestKey))
      ).toEqual([`claude:${name}`])
      expect(own.at(-1)!.final).toBe(true)
    }
  })

  it('captures usage once even when terminal events are repeated', async () => {
    const s = await setup()
    const cwd = join(s.dir, 'work')
    await mkdir(cwd)
    const transcriptDir = join(s.dir, '.codex', 'sessions', '2026', '01', '01')
    await mkdir(transcriptDir, { recursive: true })
    await writeFile(
      join(transcriptDir, 'rollout-thread_1.jsonl'),
      (
        await readFile(
          join(
            __dirname,
            '..',
            'daemon',
            '__fixtures__',
            'usage',
            'codex-rollout.jsonl'
          ),
          'utf8'
        )
      ).replaceAll('sess_codex_123', 'thread_1')
    )
    const session = {
      id: 'agex_example',
      projectId: 'proj_1',
      identity: { model: { value: 'o3-mini' } },
    } as unknown as AgentSessionStatus
    const sessionLookup = vi.fn(async () => session)
    const usageTrackingEnabled = vi.fn(async () => true)
    const forwarder = new RexForwarder({
      ...s.options,
      api: {
        reports: vi.fn(async () => []),
        session: sessionLookup,
        usageTrackingEnabled,
      },
      homeDir: s.dir,
    })
    await forwarder.recordLaunch(ref, 'agex_example', 123, undefined, {
      cwd,
      harness: 'codex',
      nativeRef: 'codex:thread_1',
      accountRef: 'codex_work',
    })
    await Promise.all([
      forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } }),
      forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } }),
    ])
    await forwarder.event({ type: 'closed', ref })
    const usageOps = (await s.queued()).filter((op) => op.kind === 'usage')
    expect(usageOps).toHaveLength(1)
    expect(usageOps[0]).toMatchObject({
      executionId: 'agex_example',
      body: { observations: expect.arrayContaining([expect.any(Object)]) },
    })
    expect(sessionLookup).toHaveBeenCalledOnce()
    expect(usageTrackingEnabled).toHaveBeenCalledOnce()
  })

  it.each([
    ['claude', 'claude-code:sess_1'],
    ['codex', null],
  ])(
    'reads the usage of a recipe %s worker and revokes its telemetry',
    async (harness, nativeRef) => {
      const s = await setup()
      const folder =
        harness === 'claude'
          ? join(s.dir, '.claude', 'projects', 'repo')
          : join(s.dir, '.codex', 'sessions', '2026', '01', '01')
      await mkdir(folder, { recursive: true })
      if (harness === 'claude')
        await writeFile(
          join(folder, 'sess_1.jsonl'),
          `${JSON.stringify({
            requestId: 'one',
            timestamp: '2026-12-02T13:46:14Z',
            message: {
              id: 'msg_one',
              model: 'claude-opus-5-5',
              usage: { input_tokens: 10, output_tokens: 5 },
            },
          })}\n`
        )
      else
        await writeFile(
          join(folder, 'rollout-thread_1.jsonl'),
          (
            await readFile(
              join(
                __dirname,
                '..',
                'daemon',
                '__fixtures__',
                'usage',
                'codex-rollout.jsonl'
              ),
              'utf8'
            )
          ).replaceAll('sess_codex_123', 'thread_1')
        )
      // Codex names its session on its output only.
      s.client.terminalOutput.mockImplementation(async function* () {
        yield {
          bytes: Buffer.from(
            '{"type":"thread.started","thread_id":"thread_1"}\r\n'
          ),
          exitCode: 0,
        }
      })
      await writeLaunchRecord(s.dir, 'agex_example', {
        cwd: s.dir,
        harness,
        accountRef: 'work',
        usageAccount: 'work',
        nativeRef,
        installEnv: { HOME: s.dir },
        telemetryCredentialId: 'rtcred_1',
      })
      const revoke = vi.fn(async () => {})
      const forwarder = new RexForwarder({
        ...s.options,
        homeDir: s.dir,
        revokeObserverCredential: revoke,
        api: {
          reports: vi.fn(async () => []),
          session: vi.fn(
            async () =>
              ({
                projectId: 'proj_1',
                identity: { model: { value: null } },
              }) as unknown as AgentSessionStatus
          ),
          usageTrackingEnabled: vi.fn(async () => true),
        },
      })
      // As the daemon sees it: a labelled block and nothing from the launcher.
      await connect(forwarder)
      await forwarder.event({ type: 'exit', ref, exit: { exit_code: 0 } })

      const usage = (await s.queued()).filter((op) => op.kind === 'usage')
      expect(usage.at(-1)!.body).toMatchObject({
        final: true,
        observations: expect.arrayContaining([
          expect.objectContaining({ accountRef: 'work' }),
        ]),
      })
      expect(revoke).toHaveBeenCalledExactlyOnceWith('rtcred_1')
      expect(await readLaunchRecord(s.dir, 'agex_example')).toBeNull()
    }
  )
})

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('rexBlockRef', () => {
  it('reads a block ref with or without its prefix and rejects anything else', async () => {
    const { rexBlockRef } = await import('./rex-forwarder.js')
    expect(rexBlockRef('block:ab12-cd34')).toBe('block:ab12-cd34')
    expect(rexBlockRef('AB12-CD34')).toBe('block:ab12-cd34')
    expect(rexBlockRef('not a block')).toBeNull()
    expect(rexBlockRef('---')).toBeNull()
  })
})

describe('access and longest runtime of a recipe worker', () => {
  const started = 1_800_000_000_000
  const seconds = (ms: number) => Math.floor(ms / 1000)

  afterEach(() => vi.useRealTimers())

  async function recipeWorker(record: {
    ttlSeconds: number
    maxRuntimeMs?: number
  }) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(started)
    const s = await setup()
    await writeLaunchRecord(s.dir, 'agex_example', {
      cwd: s.dir,
      harness: 'claude',
      accountRef: null,
      usageAccount: null,
      nativeRef: null,
      installEnv: {},
      credential: {
        tokenId: 'token_1',
        createdByExecutionId: 'agex_parent',
        ttlSeconds: record.ttlSeconds,
        expiresAt: seconds(started) + record.ttlSeconds,
      },
      ...(record.maxRuntimeMs
        ? { deadlineAt: started + record.maxRuntimeMs }
        : {}),
    })
    const expiries = [seconds(started) + record.ttlSeconds]
    const lateRenewals: number[] = []
    const refresh = vi.fn(
      async (_id: string, _parent: unknown, ttl: number) => {
        // Projects refuses to renew a token that has run out.
        if (seconds(Date.now()) >= expiries.at(-1)!)
          lateRenewals.push(Date.now())
        expiries.push(seconds(Date.now()) + ttl)
        return { data: { expiresAt: expiries.at(-1)! }, error: null }
      }
    )
    const options = {
      ...s.options,
      homeDir: s.dir,
      now: () => Date.now(),
      refreshDelegationToken: refresh,
    }
    return { ...s, options, refresh, lateRenewals }
  }

  const terminalOp = async (s: Awaited<ReturnType<typeof recipeWorker>>) =>
    (await s.queued()).find(
      (op) => op.kind === 'runtime-update' && 'terminationReason' in op.body
    )

  it('keeps the access past its first credential and over a daemon restart, then stops at the longest runtime', async () => {
    const s = await recipeWorker({
      ttlSeconds: 3600,
      maxRuntimeMs: 3 * 3_600_000,
    })
    const first = new RexForwarder(s.options)
    await first.reconcile()

    await vi.advanceTimersByTimeAsync(3_300_000)
    expect(s.refresh).toHaveBeenCalledWith('token_1', 'agex_parent', 3600)
    await first.stop()
    expect(s.client.close).not.toHaveBeenCalled()

    // The launch record is not read again: the state of the daemon holds both.
    const restarted = new RexForwarder(s.options)
    await restarted.reconcile()
    await vi.advanceTimersByTimeAsync(3_300_000)
    await vi.advanceTimersByTimeAsync(3_300_000)
    expect(s.refresh).toHaveBeenCalledTimes(3)
    expect(s.lateRenewals).toEqual([])

    await vi.advanceTimersByTimeAsync(900_000)
    await vi.waitFor(async () =>
      expect((await terminalOp(s))?.body).toMatchObject({
        terminationReason: 'max-runtime',
      })
    )
    expect(s.client.close).toHaveBeenCalledWith(ref)
    await vi.advanceTimersByTimeAsync(7_200_000)
    expect(s.refresh).toHaveBeenCalledTimes(3)
    await restarted.stop()
  })

  it('stops a worker whose longest runtime is one minute', async () => {
    const s = await recipeWorker({ ttlSeconds: 60, maxRuntimeMs: 60_000 })
    const forwarder = new RexForwarder(s.options)
    await forwarder.reconcile()

    await vi.advanceTimersByTimeAsync(59_000)
    expect(s.client.close).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.waitFor(async () =>
      expect((await terminalOp(s))?.body).toMatchObject({
        terminationReason: 'max-runtime',
      })
    )
    await forwarder.stop()
  })

  it('neither renews nor stops a worker that has ended and waits for its reports', async () => {
    const s = await recipeWorker({ ttlSeconds: 60, maxRuntimeMs: 60_000 })
    const options = {
      ...s.options,
      reportPollMs: 3_600_000,
      api: {
        reports: async () => null,
        session: async () => null,
        usageTrackingEnabled: async () => false,
      } as never,
    }
    const first = new RexForwarder(options)
    await first.reconcile()
    await first.event({ type: 'exit', ref, exit: { exit_code: 1 } })
    await vi.advanceTimersByTimeAsync(120_000)
    await first.stop()

    // A restarted daemon reads the waiting end, while Rex is away.
    s.client.list.mockRejectedValue(new Error('Rex is away'))
    const restarted = new RexForwarder(options)
    await expect(restarted.reconcile()).rejects.toThrow('Rex is away')
    await vi.advanceTimersByTimeAsync(120_000)

    expect(s.refresh).not.toHaveBeenCalled()
    expect(s.client.close).not.toHaveBeenCalled()
    await restarted.stop()
  })

  it('says on the session when the access ends if it cannot be renewed', async () => {
    const s = await recipeWorker({ ttlSeconds: 3600 })
    s.refresh.mockResolvedValue({
      data: null,
      error: 'The delegation token is invalid, expired, or revoked.',
      code: 'projects/delegation-token-invalid',
    } as never)
    const activity = vi.fn(async () => {})
    const forwarder = new RexForwarder({
      ...s.options,
      api: {
        activity,
        session: async () => null,
        reports: async () => [],
        usageTrackingEnabled: async () => false,
      },
    })
    await forwarder.reconcile()

    await vi.advanceTimersByTimeAsync(3_300_000)
    await vi.waitFor(() =>
      expect(activity).toHaveBeenCalledWith(
        'agex_example',
        expect.stringContaining(new Date(started + 3_600_000).toISOString()),
        false
      )
    )
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(s.refresh).toHaveBeenCalledTimes(1)
    await forwarder.stop()
  })
})
