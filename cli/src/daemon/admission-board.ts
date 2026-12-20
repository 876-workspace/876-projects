import type {
  ClaimExecutionRequest,
  ClaimResult,
  ExecutionExitClass,
  ExecutionRequestReason,
} from '@876/projects'

import type { DaemonApi } from './api.js'
import { readMachineCredential } from './machine-monitor.js'

/** What the server decided for one queued launch in a claim round. */
export type Verdict =
  | { kind: 'granted'; leaseId: string }
  | { kind: 'wait'; code: ExecutionRequestReason; detail: string }
  | { kind: 'ended'; state: string }
  | { kind: 'none' }

export type PostableLaunch = {
  /** The child Execution id, which keys the request. */
  key: string
  runId: string
  parentExecutionId: string
  briefId: string
  memoryMb: number
  after: string[]
  join: boolean
  accountRef?: string | null
}

type RuntimeContext = {
  capacity: ClaimExecutionRequest['capacity']
  live: readonly {
    key: string
    pid?: number | null
    startTime?: string | null
  }[]
}

export type RuntimeAdmission = {
  key: string
  leaseId: string | null
  verdict: Verdict
  active: boolean
}

export type RuntimeAdmissionTracker = {
  claim(input: PostableLaunch): Promise<RuntimeAdmission | null>
  acknowledge(
    key: string,
    leaseId: string,
    pid: number,
    startTime?: string
  ): Promise<void>
  finish(
    key: string,
    leaseId: string | null,
    exitClass: ExecutionExitClass,
    summary: string | null
  ): Promise<void>
}

export type AdmissionRound = {
  verdict(key: string): Verdict
  /** 1-based position among waiting requests reported by the board. */
  position?(key: string): number | null
}

/** A round with no server answer: every launch falls back to the machine's own checks. */
export const NO_ROUND: AdmissionRound = {
  verdict: () => ({ kind: 'none' }),
  position: () => null,
}

const LOG_EVERY_MS = 60_000

/**
 * The daemon's side of the shared execution board (D07): it posts its queued
 * launches, takes the server's atomic claim, and reports the process start and
 * end. Any server failure returns `null`, and the machine's own slot and
 * memory checks carry on alone: the board never blocks work.
 */
export class ServerAdmission {
  private readonly posted = new Set<string>()
  private readonly leases = new Map<string, string>()
  private lastLogAt = 0

  constructor(
    private readonly deps: {
      api: () => DaemonApi | null
      homeDir: string
      machineId: string
      log: (message: string) => void
      now?: () => number
    }
  ) {}

  private async access() {
    const api = this.deps.api()?.executionRequests
    if (!api) return null
    const credential = await readMachineCredential(this.deps.homeDir)
    if (!credential || credential.machineId !== this.deps.machineId) return null
    return { api, credential: credential.credential }
  }

  private fail(action: string, error: unknown) {
    const now = this.deps.now?.() ?? Date.now()
    if (now - this.lastLogAt < LOG_EVERY_MS) return
    this.lastLogAt = now
    this.deps.log(
      `warning: execution board ${action} failed, using this machine's own checks: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  /** Posts new launches, then takes one claim round. `null` when the server cannot answer. */
  async round(input: {
    launches: readonly PostableLaunch[]
    capacity: ClaimExecutionRequest['capacity']
    live: readonly {
      key: string
      pid?: number | null
      startTime?: string | null
    }[]
    holds: ClaimExecutionRequest['holds']
  }): Promise<AdmissionRound | null> {
    const access = await this.access()
    if (!access || input.launches.length === 0) return null
    try {
      for (const launch of input.launches) {
        if (this.posted.has(launch.key) || this.leases.has(launch.key)) continue
        await access.api.post(this.deps.machineId, access.credential, {
          ...launch,
          machineId: this.deps.machineId,
          routes: [],
          scopePaths: [],
        })
        this.posted.add(launch.key)
      }
      const result = await access.api.claim(
        this.deps.machineId,
        access.credential,
        {
          capacity: input.capacity,
          live: [...input.live],
          holds: input.holds,
          keys: input.launches.map((launch) => launch.key),
        }
      )
      const round = roundOf(result)
      if (result.claimed?.leaseId)
        this.leases.set(result.claimed.key, result.claimed.leaseId)
      return round
    } catch (error) {
      this.fail('claim', error)
      return null
    }
  }

  /** Posts an admission record and takes one advisory claim for a non-process runtime. */
  async claimRuntime(
    launch: PostableLaunch,
    input: RuntimeContext
  ): Promise<RuntimeAdmission | null> {
    const round = await this.round({
      launches: [launch],
      capacity: input.capacity,
      live: input.live,
      holds: [],
    })
    if (!round) return null
    const verdict = round.verdict(launch.key)
    const leaseId = verdict.kind === 'granted' ? verdict.leaseId : null
    if (leaseId) this.leases.set(launch.key, leaseId)
    else this.leases.delete(launch.key)
    return {
      key: launch.key,
      leaseId,
      verdict,
      active: leaseId !== null || this.posted.has(launch.key),
    }
  }

  /** Adapter used by non-process runtimes. */
  runtimeAdmission(
    context: () => Promise<RuntimeContext>
  ): RuntimeAdmissionTracker {
    return {
      claim: async (input) => {
        try {
          return await this.claimRuntime(input, await context())
        } catch (error) {
          this.fail('claim', error)
          return null
        }
      },
      acknowledge: async (key, leaseId, pid, startTime) => {
        await this.acknowledgeRuntime(key, leaseId, {
          pid,
          ...(startTime ? { startTime } : {}),
        })
      },
      finish: async (key, leaseId, exitClass, summary) => {
        try {
          await this.finishRuntime(key, leaseId, exitClass, summary)
        } catch (error) {
          this.fail('finish', error)
        }
      },
    }
  }

  /** Marks a non-process worker as running once its process identity is known. */
  async acknowledgeRuntime(
    key: string,
    leaseId: string | null,
    process: { pid: number; startTime?: string }
  ): Promise<boolean | null> {
    const resolved = leaseId ?? this.leases.get(key) ?? null
    if (!resolved) return null
    const result = await this.acknowledge(key, resolved, 'running', {
      pid: process.pid,
      ...(process.startTime ? { startTime: process.startTime } : {}),
    })
    if (result === false) this.leases.delete(key)
    return result
  }

  /** Finishes a non-process launch from the runtime's terminal update. */
  async finishRuntime(
    key: string,
    leaseId: string | null,
    exitClass: ExecutionExitClass,
    summary: string | null
  ): Promise<void> {
    const resolved = leaseId ?? this.leases.get(key) ?? null
    this.leases.delete(key)
    if (this.posted.has(key) || resolved)
      await this.finish(key, resolved, exitClass, summary)
  }

  /**
   * Renews leases for live workers when nothing is queued (`keys: []` claims
   * nothing while letting the server refresh active leases and reconcile dead ones).
   */
  async renew(input: {
    capacity: ClaimExecutionRequest['capacity']
    live: readonly {
      key: string
      pid?: number | null
      startTime?: string | null
    }[]
  }): Promise<boolean> {
    const access = await this.access()
    if (!access || input.live.length === 0) return false
    try {
      await access.api.claim(this.deps.machineId, access.credential, {
        capacity: input.capacity,
        live: [...input.live],
        holds: [],
        keys: [],
      })
      return true
    } catch (error) {
      this.fail('renew', error)
      return false
    }
  }

  /** The process exists (or is about to): the reservation becomes a running request. */
  async acknowledge(
    key: string,
    leaseId: string,
    phase: 'starting' | 'running',
    process?: { pid: number; startTime?: string }
  ): Promise<boolean | null> {
    const access = await this.access()
    if (!access) return null
    try {
      return await access.api.acknowledge(
        this.deps.machineId,
        access.credential,
        key,
        {
          leaseId,
          phase,
          ...(process
            ? {
                pid: process.pid,
                ...(process.startTime ? { startTime: process.startTime } : {}),
              }
            : {}),
        }
      )
    } catch (error) {
      this.fail('acknowledge', error)
      return null
    }
  }

  /** The machine's own checks refused a reservation; it goes back in line. */
  async release(
    key: string,
    leaseId: string,
    code: ExecutionRequestReason,
    detail: string
  ): Promise<void> {
    const access = await this.access()
    if (!access) return
    await access.api
      .release(this.deps.machineId, access.credential, key, {
        leaseId,
        reasonCode: code,
        reasonDetail: detail.slice(0, 300),
      })
      .catch((error) => this.fail('release', error))
  }

  async finish(
    key: string,
    leaseId: string | null,
    exitClass: ExecutionExitClass,
    summary: string | null
  ): Promise<void> {
    this.posted.delete(key)
    const access = await this.access()
    if (!access) return
    await access.api
      .finish(this.deps.machineId, access.credential, key, {
        ...(leaseId ? { leaseId } : {}),
        exitClass,
        ...(summary ? { summary: summary.slice(0, 500) } : {}),
      })
      .catch((error) => this.fail('finish', error))
  }
}

export function roundOf(result: ClaimResult): AdmissionRound {
  const verdicts = new Map<string, Verdict>()
  const positions = new Map<string, number>()
  result.waiting.forEach((request, index) => {
    verdicts.set(request.key, {
      kind: 'wait',
      code: request.reasonCode ?? 'MACHINE_AT_CAPACITY',
      detail: request.reasonDetail ?? 'waiting for the machine',
    })
    positions.set(request.key, index + 1)
  })
  for (const request of result.ended)
    verdicts.set(request.key, { kind: 'ended', state: request.state })
  if (result.claimed?.leaseId)
    verdicts.set(result.claimed.key, {
      kind: 'granted',
      leaseId: result.claimed.leaseId,
    })
  return {
    verdict: (key) => verdicts.get(key) ?? { kind: 'none' },
    position: (key) => positions.get(key) ?? null,
  }
}
