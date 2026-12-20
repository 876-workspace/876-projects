import { learnRexQuotaFailure } from '../daemon/usage-failure.js'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { sanitizeActivityText } from '@876/projects/agent-activity'
import type { ExecutionExitClass } from '@876/projects'
import type {
  RuntimeAdmission,
  RuntimeAdmissionTracker,
} from '../daemon/admission-board.js'
import type { Outbox } from '../daemon/outbox.js'
import { formatLeftoverProcessesList } from '../daemon/notices.js'
import type { StoppedLeftoverProcess } from '../daemon/state.js'
import {
  RexClient,
  RexServerRestarted,
  type RexBlock,
  type RexEvent,
  type RexExit,
  type RexVersion,
} from './rex-client.js'
import { supportedRex } from './rex-config.js'

const executionLabel = /^(?:agex_|offline-)[a-zA-Z0-9_-]+(?:#\d+)?$/
const baseExecutionId = (label: string) => label.replace(/#\d+$/, '')
/** A label without a suffix is attempt 1. */
const executionAttempt = (label: string): number => {
  const match = /#(\d+)$/.exec(label)
  return match ? Number(match[1]) : 1
}
const trackedSchema = z.object({
  executionId: z.string(),
  attempt: z.number().int().positive().default(1),
  pid: z.number().int().positive().nullable(),
  label: z.string(),
  terminal: z.boolean(),
  cancelled: z.boolean().optional(),
  stopReason: z.enum(['cancelled', 'max-runtime']).optional(),
  cancelReason: z.string().optional(),
  startedAt: z.number().optional(),
  deadlineAt: z.number().optional(),
})
const stateSchema = z.object({
  instance: z.string().optional(),
  tracked: z.record(z.string(), trackedSchema),
  registrations: z.record(z.string(), z.string()),
  deadlines: z.record(z.string(), z.number()).default({}),
})
type Tracked = z.infer<typeof trackedSchema>
export type RexLaunchMetadata = {
  key: string
  runId: string
  parentExecutionId: string
  briefId: string
  memoryMb: number
  after: string[]
  join: boolean
  accountRef?: string | null
  harness?: string | null
  model?: string | null
}
export type RexFacts = {
  kind: 'rex'
  version: string
  apiRevision: number
  healthy: boolean
}

type Options = {
  client: Pick<
    RexClient,
    'version' | 'server' | 'list' | 'inspect' | 'process' | 'events' | 'close'
  >
  outbox: Pick<Outbox, 'enqueue'>
  machineId: string
  stateFile?: string
  registrations?: () => Promise<ReadonlyArray<readonly [string, string]>>
  closeExited?: boolean
  onTerminal?: (executionId: string) => Promise<void>
  /** Stops what a recipe worker left running, after the grace period. */
  sweepLeftovers?: (
    pid: number,
    maxAgeSeconds: number | null
  ) => Promise<StoppedLeftoverProcess[]>
  admission?: RuntimeAdmissionTracker
  log: (message: string) => void
  now?: () => number
  bootTimeMs?: () => Promise<number | null>
  reconcileMs?: number
  retryMs?: number
}

async function hostBootTimeMs(): Promise<number | null> {
  const stat = await readFile('/proc/stat', 'utf8').catch(() => '')
  const match = /^btime\s+(\d+)$/m.exec(stat)
  return match ? Number(match[1]) * 1000 : null
}

/** Observes Rex-owned processes. All Projects mutations are queued durably. */
export class RexForwarder {
  private tracked = new Map<string, Tracked>()
  // Retain the first deadline even when Rex removes a previous attempt's block.
  private deadlines = new Map<string, number>()
  private registrations = new Map<string, string>()
  private admissions = new Map<string, RuntimeAdmission>()
  private launches = new Map<string, RexLaunchMetadata>()
  private instance?: string
  private factsValue?: RexFacts
  private serial = Promise.resolve()
  private warned = new Set<string>()
  private controller = new AbortController()
  private task?: Promise<void>
  private initialized = false

  constructor(private readonly options: Options) {}
  get facts() {
    return this.factsValue
  }

  runningCount(): number {
    return this.running().length
  }

  running(): ReadonlyArray<{
    key: string
    executionId: string
    pid: number | null
    startTime: null
  }> {
    return [...this.tracked.values()]
      .filter((entry) => !entry.terminal)
      .map((entry) => ({
        key: entry.executionId,
        executionId: entry.executionId,
        pid: entry.pid,
        startTime: null,
      }))
  }

  private queue<T>(work: () => Promise<T>) {
    const next = this.serial.then(work)
    this.serial = next.then(() => {}, () => {})
    return next
  }

  private async load() {
    if (this.initialized) return
    if (this.options.stateFile) {
      try {
        const state = stateSchema.parse(
          JSON.parse(await readFile(this.options.stateFile, 'utf8'))
        )
        this.instance = state.instance
        this.tracked = new Map(Object.entries(state.tracked))
        this.registrations = new Map(Object.entries(state.registrations))
        this.deadlines = new Map(Object.entries(state.deadlines))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    this.initialized = true
  }

  private async save() {
    const file = this.options.stateFile
    if (!file) return
    const tmp = file + '.tmp'
    await writeFile(
      tmp,
      JSON.stringify({
        instance: this.instance,
        tracked: Object.fromEntries(this.tracked),
        registrations: Object.fromEntries(this.registrations),
        deadlines: Object.fromEntries(this.deadlines),
      }),
      { mode: 0o600 }
    )
    await rename(tmp, file)
  }

  register(blockRef: string, executionId: string) {
    return this.queue(async () => {
      await this.load()
      if (
        !executionLabel.test(executionId) ||
        !/^block:[a-f0-9-]+$/.test(blockRef)
      )
        return
      this.registrations.set(blockRef, baseExecutionId(executionId))
      await this.save()
      if (this.facts?.healthy)
        await this.adopt(await this.options.client.inspect(blockRef))
    })
  }

  cancel(executionId: string, reason?: string): Promise<boolean> {
    return this.queue(async () => {
      await this.load()
      const match = [...this.tracked].find(
        ([, entry]) =>
          !entry.terminal && baseExecutionId(entry.executionId) === executionId
      )
      if (!match) return false

      const [ref, entry] = match
      await this.stopWorker(ref, entry, 'cancelled', reason)
      return true
    })
  }

  private async stopWorker(
    ref: string,
    entry: Tracked,
    reason: 'cancelled' | 'max-runtime',
    detail?: string
  ) {
    entry.stopReason = reason
    entry.cancelReason = detail
    try {
      await this.options.client.close(ref)
    } catch (error) {
      this.options.log(`Rex block close failed: ${String(error)}`)
    }
    await this.terminal(ref, entry)
  }

  /** The launcher already queried the child immediately after creation. Persist
   * that identity so a restored shell cannot be mistaken for this worker. */
  recordLaunch(
    blockRef: string,
    executionId: string,
    pid: number | null,
    deadlineAt?: number,
    launch?: RexLaunchMetadata
  ) {
    return this.queue(async () => {
      await this.load()
      if (!executionLabel.test(executionId)) return
      const id = baseExecutionId(executionId)
      if (deadlineAt !== undefined && !this.deadlines.has(id))
        this.deadlines.set(id, deadlineAt)
      if (launch) this.launches.set(blockRef, launch)
      const entry = this.tracked.get(blockRef)
      if (entry) {
        if (launch && !this.admissions.has(blockRef))
          await this.claimAdmission(launch, blockRef, pid ?? entry.pid)
        // A created event can arrive before the launcher records its deadline.
        if (entry.deadlineAt === undefined && this.deadlines.has(id)) {
          entry.deadlineAt = this.deadlines.get(id)
          await this.save()
          if (!entry.terminal) await this.sendStarted(blockRef, entry, true)
        }
        if (entry.terminal) return
        if (!entry.pid && pid) {
          entry.pid = pid
          await this.send(blockRef, entry, 'pid', { pid })
          await this.save()
        }
        if (!pid) return
        if (entry.pid && entry.pid !== pid) {
          await this.terminal(blockRef, entry, undefined, 'Rex restored a fresh shell')
          return
        }
        return
      }
      await this.recordStarted(blockRef, id, executionId, pid, launch)
    })
  }

  private async recordStarted(
    ref: string,
    executionId: string,
    label: string,
    pid: number | null,
    launch?: RexLaunchMetadata
  ) {
    const attempt = executionAttempt(label)
    const entry: Tracked = {
      executionId: baseExecutionId(executionId),
      attempt,
      label,
      pid,
      terminal: false,
      startedAt: this.options.now?.() ?? Date.now(),
      deadlineAt: this.deadlines.get(baseExecutionId(executionId)),
    }
    this.tracked.set(ref, entry)
    await this.save()
    if (launch) await this.claimAdmission(launch, ref, pid)
    await this.sendStarted(ref, entry)
    return entry
  }

  private async claimAdmission(
    launch: RexLaunchMetadata,
    blockRef: string,
    pid: number | null
  ) {
    const admission = await this.options.admission
      ?.claim({
        key: launch.key,
        runId: launch.runId,
        parentExecutionId: launch.parentExecutionId,
        briefId: launch.briefId,
        memoryMb: launch.memoryMb,
        after: launch.after,
        join: launch.join,
        accountRef: launch.accountRef ?? null,
      })
      .catch(() => null)
    if (!admission) return null
    this.admissions.set(blockRef, admission)
    if (admission.leaseId && pid)
      await this.acknowledgeAdmission(admission.key, admission.leaseId, pid)
    return admission
  }

  private async acknowledgeAdmission(
    key: string,
    leaseId: string,
    pid: number
  ) {
    await this.options.admission
      ?.acknowledge(key, leaseId, pid)
      .catch(() => undefined)
  }

  private async sendStarted(ref: string, entry: Tracked, replace = false) {
    const { label, pid, attempt, deadlineAt } = entry
    const launch = this.launches.get(ref)
    const model = launch?.model && launch.model !== 'default' ? launch.model : undefined
    await this.send(ref, entry, 'started', {
      provider: 'rex',
      ...(executionLabel.test(label) ? { authority: 'projects' } : {}),
      runtimeStatus: 'running',
      machineId: this.options.machineId,
      threadRef: ref,
      ...(pid ? { pid } : {}),
      ...(launch?.harness ? { harness: launch.harness } : {}),
      ...(model ? { model } : {}),
      metadata: {
        rexRef: ref,
        rexLabel: sanitizeActivityText(label) ?? '',
        rexAttempt: attempt,
        ...(deadlineAt !== undefined
          ? { deadlineAt: new Date(deadlineAt).toISOString() }
          : {}),
        ...(launch?.memoryMb ? { memoryMb: launch.memoryMb } : {}),
      },
    }, replace)
  }

  private async send(
    ref: string,
    entry: Tracked,
    event: string,
    body: object,
    replace = false
  ) {
    await this.options.outbox.enqueue(
      'rex:' + ref + ':' + event,
      entry.executionId,
      { kind: 'runtime-update', body },
      replace
    )
  }

  private async terminal(
    ref: string,
    entry: Tracked,
    exit?: RexExit,
    detail = 'Rex server restarted'
  ) {
    if (entry.terminal) return
    const now = this.options.now?.() ?? Date.now()
    const occurredAt = new Date(now).toISOString()
    const restartDetail = `${detail}; restart with eight76 restart --execution ${entry.executionId}`
    const stopReason =
      entry.stopReason ?? (entry.cancelled ? 'cancelled' : undefined)
    if (exit && !stopReason)
      await learnRexQuotaFailure(
        entry.executionId,
        this.options.machineId,
        exit,
        Math.floor(now / 1000)
      ).catch((error) => this.options.log(`Quota evidence: ${String(error)}`))
    // Only recipe blocks are swept; a terminal adopted through a hook stays the user's.
    let leftovers: StoppedLeftoverProcess[] = []
    if (executionLabel.test(entry.label) && entry.pid && this.options.sweepLeftovers) {
      leftovers = await this.options
        .sweepLeftovers(
          entry.pid,
          entry.startedAt === undefined
            ? null
            : Math.ceil((now - entry.startedAt) / 1000) + 1
        )
        .catch((error) => {
          this.options.log(`Rex leftover cleanup failed: ${String(error)}`)
          return []
        })
      if (leftovers.length)
        this.options.log(
          `stopped leftover processes for ${entry.executionId}: ${formatLeftoverProcessesList(leftovers)}`
        )
    }
    await this.send(ref, entry, 'terminal', {
      provider: 'rex',
      runtimeStatus: exit || stopReason ? 'exited' : 'lost',
      ...(stopReason
        ? { exitedAt: Math.floor(now / 1000), terminationReason: stopReason }
        : exit
          ? {
              exitedAt: Math.floor(now / 1000),
              exitCode: exit.exit_code,
              ...(exit.error ? { terminationReason: exit.error } : {}),
              ...(exit.error?.startsWith('signal: ')
                ? { signal: exit.error.slice(8) }
                : {}),
            }
          : { terminationReason: restartDetail }),
      metadata: {
        rexRef: ref,
        rexAttempt: entry.attempt,
        ...(exit || stopReason ? { rexExitedAt: occurredAt } : {}),
        ...(entry.cancelReason !== undefined
          ? { cancelReason: entry.cancelReason }
          : {}),
        ...(leftovers.length ? { leftoverProcesses: leftovers } : {}),
      },
    })
    entry.terminal = true
    await this.save()
    const admission = this.admissions.get(ref)
    if (admission && this.options.admission)
      await this.options.admission
        .finish(
          admission.key,
          admission.leaseId,
          this.exitClass(exit, stopReason),
          detail
        )
        .catch(() => undefined)
    this.admissions.delete(ref)
    this.launches.delete(ref)
    if (stopReason || executionLabel.test(entry.label)) {
      const cleanup = this.options.onTerminal?.(entry.executionId).catch(
        (error) => {
          this.options.log('Rex launch credential cleanup failed: ' + String(error))
        }
      )
      if (stopReason) await cleanup
    }
    // On observed exits, recipe blocks stay open until the exit is durably queued. A user
    // terminal adopted through a hook remains under the user's control.
    if (
      !stopReason &&
      executionLabel.test(entry.label) &&
      this.options.closeExited !== false
    ) {
      await this.options.client.close(ref).catch(() => {})
    }
  }

  private exitClass(
    exit: RexExit | undefined,
    stopReason: 'cancelled' | 'max-runtime' | undefined
  ): ExecutionExitClass {
    if (stopReason === 'cancelled') return 'cancelled'
    if (stopReason === 'max-runtime') return 'failed'
    if (!exit) return 'machine-lost'
    if (exit.error?.startsWith('signal: ')) return 'external-kill'
    return exit.exit_code === 0 ? 'completed' : 'failed'
  }

  private async adopt(
    block: RexBlock,
    observedExit?: RexExit,
    heartbeat = false
  ) {
    const ref = block.block_id
    const label = block.label ?? ''
    const id = executionLabel.test(label)
      ? baseExecutionId(label)
      : this.registrations.get(ref)
    if (!id || block.creator_name !== 'com.superlogical.terminal') return
    let entry = this.tracked.get(ref)
    if (entry?.terminal) return
    const process = await this.options.client.process(ref)
    const pid = process.child?.pid ?? null
    if (!entry)
      entry = await this.recordStarted(ref, id, label, pid)
    if (pid && entry.pid && pid !== entry.pid) {
      await this.terminal(ref, entry, undefined, 'Rex restored a fresh shell')
    } else if (observedExit || process.last_exit) {
      await this.terminal(ref, entry, observedExit ?? process.last_exit!)
    } else if (pid && !entry.pid) {
      entry.pid = pid
      await this.send(ref, entry, 'pid', { pid })
      await this.save()
    } else if (pid && heartbeat) {
      await this.send(ref, entry, 'heartbeat', { heartbeat: true }, true)
    }
  }

  private async lostAll() {
    for (const [ref, entry] of this.tracked) await this.terminal(ref, entry)
  }

  /** A successful complete list is evidence of missing blocks. Failed queries are not. */
  async reconcile(heartbeat = true, instance?: string) {
    await this.load()
    for (const [ref, id] of (await this.options.registrations?.()) ?? []) {
      if (executionLabel.test(id)) this.registrations.set(ref, baseExecutionId(id))
    }
    const blocks = await this.options.client.list()
    const present = new Set(blocks.map((block) => block.block_id))
    const bootTime = await (this.options.bootTimeMs ?? hostBootTimeMs)()
    const serverRestarted =
      instance !== undefined &&
      this.instance !== undefined &&
      instance !== this.instance
    for (const [ref, entry] of this.tracked) {
      if (!present.has(ref)) {
        const hostRestarted =
          entry.startedAt !== undefined &&
          bootTime !== null &&
          entry.startedAt < bootTime
        // A lost runtime ends the Execution as interrupted in Projects.
        let detail = serverRestarted
          ? 'Rex server restarted'
          : 'Rex block disappeared'
        if (hostRestarted) detail = 'Host restarted'
        await this.terminal(ref, entry, undefined, detail)
        this.tracked.delete(ref)
        this.registrations.delete(ref)
      }
    }
    if (serverRestarted) await this.lostAll()
    if (instance !== undefined) {
      this.instance = instance
      await this.save()
    }
    for (const block of blocks) await this.adopt(block, undefined, heartbeat)
    const now = this.options.now?.() ?? Date.now()
    for (const [ref, entry] of this.tracked) {
      if (
        !entry.terminal &&
        entry.deadlineAt !== undefined &&
        entry.deadlineAt <= now
      )
        await this.stopWorker(ref, entry, 'max-runtime')
    }
    await this.save()
  }

  async event(event: RexEvent) {
    await this.load()
    const entry = this.tracked.get(event.ref)
    if (entry?.terminal) return
    switch (event.type) {
      case 'created':
      case 'changed':
        await this.adopt(await this.options.client.inspect(event.ref))
        break
      case 'exit':
        if (entry) await this.terminal(event.ref, entry, event.exit)
        else
          await this.adopt(
            await this.options.client.inspect(event.ref),
            event.exit
          )
        break
      case 'closed':
        if (entry)
          await this.terminal(event.ref, entry, undefined, 'Rex block closed')
        break
      case 'status':
        if (entry) {
          const status = event.status
          await this.send(
            event.ref,
            entry,
            'status',
            {
              metadata: {
                rexProgramStatus: {
                  state: sanitizeActivityText(status.state),
                  ...(status.kind
                    ? { kind: sanitizeActivityText(status.kind) }
                    : {}),
                  ...(status.progress !== undefined
                    ? { progress: status.progress }
                    : {}),
                  ...(status.id !== undefined
                    ? {
                        id:
                          status.id === ''
                            ? ''
                            : sanitizeActivityText(status.id),
                      }
                    : {}),
                  ...(status.app
                    ? { app: sanitizeActivityText(status.app) }
                    : {}),
                  occurredAt: new Date(
                    this.options.now?.() ?? Date.now()
                  ).toISOString(),
                },
              },
            },
            true
          )
        }
        break
    }
  }

  private health(version: RexVersion, healthy: boolean) {
    this.factsValue = {
      kind: 'rex',
      version: version.rex_version,
      apiRevision: version.api_revision,
      healthy,
    }
  }

  private warn(message: string) {
    if (this.warned.has(message)) return
    this.warned.add(message)
    this.options.log(message)
  }

  start() {
    this.task ??= this.run()
    return this.task
  }

  async stop() {
    this.controller.abort()
    await this.task
  }

  private async run() {
    const signal = this.controller.signal
    let version: RexVersion | undefined
    while (!signal.aborted) {
      const connection = new AbortController()
      const abort = () => connection.abort()
      signal.addEventListener('abort', abort, { once: true })
      let timer: ReturnType<typeof setInterval> | undefined
      let reconcileError: unknown
      let reconciling = false
      try {
        await this.queue(() => this.load())
        version = await this.options.client.version()
        const server = await this.options.client.server()
        if (!supportedRex(version) || !supportedRex(server)) {
          const unsupported = supportedRex(version) ? server : version
          this.health(unsupported, false)
          this.warn(
            'Unsupported Rex version/API: ' +
              unsupported.rex_version +
              ' / ' +
              unsupported.api_revision +
              '; requires 1.0.x / 31'
          )
          return
        }
        await this.queue(() => this.reconcile(false, server.instance_id))
        this.health(server, true)
        timer = setInterval(() => {
          if (reconciling) return
          reconciling = true
          void this.queue(() => this.reconcile())
            .catch((error) => {
              reconcileError = error
              connection.abort()
            })
            .finally(() => {
              reconciling = false
            })
        }, this.options.reconcileMs ?? 60_000)
        for await (const event of this.options.client.events(
          connection.signal
        )) {
          if (signal.aborted) break
          await this.queue(() => this.event(event)).catch(() => {
            /* A block may close before inspect. Reconcile on the next list. */
          })
        }
        if (reconcileError) throw reconcileError
        if (!signal.aborted) this.health(server, false)
      } catch (error) {
        if (signal.aborted) break
        if (error instanceof RexServerRestarted)
          await this.queue(() => this.lostAll())
        if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !version)
          return
        if (version) this.health(version, false)
        this.warn('Rex unavailable; waiting to reconnect')
      } finally {
        clearInterval(timer)
        connection.abort()
        signal.removeEventListener('abort', abort)
      }
      await delay(this.options.retryMs ?? 5000, undefined, { signal }).catch(
        () => {}
      )
    }
  }
}
