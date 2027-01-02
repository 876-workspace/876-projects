import { chmod, readFile, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type {
  CheckoutReport,
  CleanupReport,
  InstalledTool,
  MachineCommand,
  MachineEnrollment,
  MachineFacts,
  MachineHeavyStats,
  MachineInventoryReport,
  MachineSessionStateResult,
  MachineSnapshot,
  ReportedSessionState,
  StopCandidate,
  T3LinkedEnvironment,
} from '@876/projects'
import type { AcceptedT3Execution, DaemonApi } from './api.js'

export type MachineCredential = {
  machineId: string
  credential: string
  accountRefSalt?: string
}

export async function readMachineCredential(
  homeDir: string
): Promise<MachineCredential | null> {
  try {
    const parsed = JSON.parse(
      await readFile(join(homeDir, '.876', 'machine-credential.json'), 'utf8')
    ) as Partial<MachineCredential>
    if (
      typeof parsed.machineId !== 'string' ||
      !parsed.machineId ||
      typeof parsed.credential !== 'string' ||
      !parsed.credential
    ) {
      return null
    }
    return {
      machineId: parsed.machineId,
      credential: parsed.credential,
      ...(typeof parsed.accountRefSalt === 'string' && parsed.accountRefSalt
        ? { accountRefSalt: parsed.accountRefSalt }
        : {}),
    }
  } catch {
    return null
  }
}
import {
  MachineInventory,
  MachineSampler,
  machineConfig,
  machineFacts,
  type MachineConfig,
  type MachineHeavyState,
} from './machine.js'
import type { ProcessObserver } from './observer.js'
import { reportSignature } from './uncommitted.js'
import {
  createT3VersionGuard,
  probeT3,
  type T3ProbeResult,
} from './runtimes/t3-probe.js'
import {
  installedToolsSignature,
  probeInstalledTools,
  sortInstalledTools,
} from './installed-tools.js'

const HEAVY_STATS_INTERVAL_MS = 10 * 60_000
const INSTALLED_TOOLS_CACHE_MS = 60 * 60_000

/** What the cleanup service gives the monitor: stop candidates to publish and commands to run. */
export type MachineFleetHooks = {
  candidates: () => readonly StopCandidate[]
  onCommands: (commands: readonly MachineCommand[]) => void
}

export type MachineMonitorOptions = {
  log?: (message: string) => void
  /** Runs once the server has enrolled this machine, with the credential it issued. */
  onEnrolled?: (enrolled: MachineEnrollment) => Promise<void> | void
  heavy?: MachineHeavyProvider
  /** Heavy-work statistics for the fleet page; sent when they change, at most every ten minutes. */
  heavyStats?: () => MachineHeavyStats | null
  fleet?: MachineFleetHooks
  /**
   * Uncommitted paths of each managed checkout, attributed to the session
   * whose process tree has it as cwd. Sent on change, at most once per
   * heartbeat; paths only, never content.
   */
  checkouts?: (
    processes: readonly { cwd: string | null; executionId: string | null }[]
  ) => Promise<CheckoutReport[]>
  /** The heartbeat's claims change marker; the path index refreshes when it moves. */
  onClaimsVersion?: (version: string) => void
  probeT3?: () => Promise<T3ProbeResult>
  probeInstalledTools?: () => Promise<InstalledTool[]>
  readAccountModels?: () => Promise<MachineInventoryReport['accountModels']>
  onAcceptedT3Executions?: (
    accepted: AcceptedT3Execution[]
  ) => Promise<void> | void
  /**
   * The state of the open sessions, which goes along in the heartbeat so that
   * it needs no request of its own; null without an open session.
   */
  sessionStates?: () => {
    sessions: ReportedSessionState[]
    answered: (results: readonly MachineSessionStateResult[]) => void
  } | null
}

export type { MachineHeavyState } from './machine.js'

export type MachineHeavyProvider = () =>
  | MachineHeavyState
  | null
  | undefined
  | Promise<MachineHeavyState | null | undefined>

/** One machine sample per heartbeat, including when no executions are running. */
export class MachineMonitor {
  private credential: string | null = null
  private accountRefSaltValue: string | null = null
  private enrolled = false
  private config: MachineConfig | null = null
  private facts: MachineFacts | null = null
  rexFacts?: () => NonNullable<MachineFacts['runtimes']>[number] | undefined
  private inventories: MachineInventoryReport | null = null
  private inventory: MachineInventory | null = null
  private repositories: { id: string; url: string | null }[] = []
  private pending: Promise<void> | null = null
  private draining = false
  private lastTick = 0
  private workerHeadroom?: MachineSnapshot['workerHeadroom']
  private lastHeartbeatAcknowledgedAt: number | null = null
  private lastHeartbeatError: string | null = null
  private lastInventoryPublished = 0
  private sentCandidates: string | null = null
  private sentCheckouts: string | null = null
  private sentHeavyStats: { key: string; at: number } | null = null
  private publishedT3Signature: string | null = null
  private cachedInstalledTools: { tools: InstalledTool[]; at: number } | null =
    null
  private publishedToolsSignature: string | null = null
  private readonly log: (message: string) => void
  private readonly probeT3Fn: () => Promise<T3ProbeResult>
  private readonly probeInstalledToolsFn: () => Promise<InstalledTool[]>
  private readonly onAcceptedT3Executions?: (
    accepted: AcceptedT3Execution[]
  ) => Promise<void> | void
  private readonly onEnrolled?: MachineMonitorOptions['onEnrolled']
  private readonly sessionStates?: MachineMonitorOptions['sessionStates']
  /** Set after a refused body: the next heartbeat goes out without the states. */
  private withoutStates = false
  private readonly heavyState?: MachineHeavyProvider
  private readonly heavyStatsProvider?: () => MachineHeavyStats | null
  private readonly fleet?: MachineFleetHooks
  private readonly checkoutsProvider?: MachineMonitorOptions['checkouts']
  private readonly onClaimsVersion?: MachineMonitorOptions['onClaimsVersion']
  private readonly readAccountModels?: MachineMonitorOptions['readAccountModels']
  private readonly t3VersionGuard: ReturnType<typeof createT3VersionGuard>
  readonly sampler: MachineSampler

  constructor(
    private readonly homeDir: string,
    readonly id: string,
    private readonly api: () => DaemonApi | null,
    private readonly observer?: ProcessObserver,
    options?: MachineMonitorOptions
  ) {
    this.sampler = new MachineSampler(homeDir)
    this.log = options?.log ?? (() => undefined)
    this.probeT3Fn = options?.probeT3 ?? (() => probeT3())
    this.probeInstalledToolsFn =
      options?.probeInstalledTools ?? (async () => {
        const tools = await probeInstalledTools(process.env)
        if (tools.length === 0) return tools
        const { withHarnessIntegrationInventory } = await import('./harness-integration-inventory.js')
        return withHarnessIntegrationInventory(this.homeDir, tools)
      })
    this.onAcceptedT3Executions = options?.onAcceptedT3Executions
    this.onEnrolled = options?.onEnrolled
    this.sessionStates = options?.sessionStates
    this.heavyState = options?.heavy
    this.heavyStatsProvider = options?.heavyStats
    this.fleet = options?.fleet
    this.checkoutsProvider = options?.checkouts
    this.onClaimsVersion = options?.onClaimsVersion
    this.readAccountModels = options?.readAccountModels
    this.t3VersionGuard = createT3VersionGuard((message) => this.log(message))
  }

  get isDraining() {
    return this.draining
  }

  get registeredRepositories(): readonly { id: string; url: string | null }[] {
    return this.repositories
  }

  get accountRefSalt(): string | null {
    return this.accountRefSaltValue
  }

  tick(
    processIds: string[] = [],
    queuedCount = 0,
    force = false,
    workerHeadroom?: MachineSnapshot['workerHeadroom']
  ): Promise<void> {
    if (workerHeadroom) this.workerHeadroom = workerHeadroom
    if (!force && Date.now() - this.lastTick < 60_000)
      return this.pending ?? Promise.resolve()
    this.pending ??= this.publish(processIds, queuedCount).finally(() => {
      this.pending = null
    })
    return this.pending
  }

  private async publish(processIds: string[], queuedCount: number) {
    const api = this.api()
    if (!api?.enrollMachine || !api.machineHeartbeat) return
    const file = join(this.homeDir, '.876', 'machine-credential.json')
    this.config ??= await machineConfig(this.homeDir)
    const baseFacts = await machineFacts(this.homeDir)
    const t3 = await this.probeT3Fn().catch((): T3ProbeResult => ({
      t3EnvironmentId: null,
      t3Version: null,
      t3LinkedEnvironments: [],
    }))
    const checkedVersion = this.t3VersionGuard.check(t3.t3Version)
    const hasT3 = Boolean(
      t3.t3EnvironmentId || checkedVersion || t3.t3LinkedEnvironments.length > 0
    )
    const t3Fields: {
      t3EnvironmentId: string | null
      t3Version: string | null
      t3LinkedEnvironments: T3LinkedEnvironment[]
    } = {
      t3EnvironmentId: t3.t3EnvironmentId,
      t3Version: checkedVersion,
      t3LinkedEnvironments: t3.t3LinkedEnvironments,
    }
    const t3Signature = JSON.stringify(t3Fields)
    const includeT3 = hasT3 || this.publishedT3Signature !== null
    const t3Changed =
      this.publishedT3Signature === null
        ? hasT3
        : t3Signature !== this.publishedT3Signature
    const now = Date.now()
    let installedTools: InstalledTool[]
    if (
      this.cachedInstalledTools &&
      now - this.cachedInstalledTools.at < INSTALLED_TOOLS_CACHE_MS
    ) {
      installedTools = this.cachedInstalledTools.tools
    } else {
      const probed = await this.probeInstalledToolsFn().catch(
        (): InstalledTool[] | null => null
      )
      if (probed !== null) {
        installedTools = sortInstalledTools(probed)
        this.cachedInstalledTools = { tools: installedTools, at: now }
      } else {
        installedTools = this.cachedInstalledTools?.tools ?? []
      }
    }
    const toolsSignature = installedToolsSignature(installedTools)
    const hasTools = installedTools.length > 0
    const includeTools = this.cachedInstalledTools !== null || hasTools || this.publishedToolsSignature !== null
    const toolsChanged =
      this.publishedToolsSignature === null
        ? hasTools
        : toolsSignature !== this.publishedToolsSignature
    const rex = this.rexFacts?.()
    const facts: MachineFacts = {
      ...baseFacts,
      ...(rex ? { runtimes: [rex] } : {}),
      ...(includeT3 ? t3Fields : {}),
      ...(includeTools ? {
        installedTools,
        ...(this.cachedInstalledTools ? {
          installedToolsSampledAt: Math.floor(this.cachedInstalledTools.at / 1000),
        } : {}),
      } : {}),
    }
    // Free disk is a live snapshot fact; it must not trigger fixed-fact updates.
    const fixed = (value: MachineFacts) =>
      JSON.stringify({ ...value, diskFreeBytes: null })
    const changedFacts =
      !this.facts || toolsChanged || fixed(facts) !== fixed(this.facts)
    if (!this.enrolled) {
      try {
        const saved = JSON.parse(await readFile(file, 'utf8')) as {
          machineId: string
          credential: string
          accountRefSalt?: string
        }
        if (saved.machineId !== this.id || typeof saved.credential !== 'string')
          throw new Error('Machine credential does not match machine-id.')
        await chmod(file, 0o600)
        this.credential = saved.credential
        if (typeof saved.accountRefSalt === 'string' && saved.accountRefSalt) {
          this.accountRefSaltValue = saved.accountRefSalt
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      if (!this.credential) {
        this.credential = `machine_${randomBytes(32).toString('base64url')}`
        await writeFile(
          file,
          JSON.stringify({ machineId: this.id, credential: this.credential }),
          { mode: 0o600 }
        )
        await chmod(file, 0o600)
      }
      const enrolled = await api.enrollMachine(
        {
          machineId: this.id,
          label: this.config.label,
          role: this.config.role,
          facts,
        },
        this.credential
      )
      this.credential = enrolled.credential
      this.accountRefSaltValue = enrolled.accountRefSalt
      await writeFile(file, JSON.stringify(enrolled), { mode: 0o600 })
      await chmod(file, 0o600)
      this.enrolled = true
      await this.onEnrolled?.(enrolled)
    }
    const heavy = await Promise.resolve()
      .then(() => this.heavyState?.() ?? null)
      .catch(() => null)
    const sample = await this.sampler.sample(
      processIds,
      queuedCount,
      heavy,
      this.workerHeadroom
    )
    const publishSnapshot = this.sampler.shouldPublish(sample)
    this.inventory ??= new MachineInventory(
      this.homeDir,
      this.config.roots,
      undefined,
      undefined,
      this.readAccountModels
    )
    // Tool probes are cached for six hours; names/mtimes and checkouts refresh here.
    const inventories = await this.inventory.collect(this.repositories)
    const inventoryChanged =
      inventories.refreshedAt - this.lastInventoryPublished >= 6 * 3600 ||
      JSON.stringify({ ...inventories, refreshedAt: 0 }) !==
        JSON.stringify(
          this.inventories && { ...this.inventories, refreshedAt: 0 }
        )
    // Observation never blocks the heartbeat. One failed scan sends nothing
    // new; a second in a row sends null, so the old list is not kept.
    const scan = await this.observer?.scan().catch(() => null)
    const processes = scan?.changed
      ? scan.processes
      : this.observer?.unknownDue
        ? null
        : undefined
    // A failed scan reports nothing new: the next heartbeat tries again.
    const checkouts = this.checkoutsProvider
      ? await this.checkoutsProvider(scan?.processes ?? []).catch(() => null)
      : null
    const checkoutsKey = checkouts && reportSignature(checkouts)
    const candidates = this.fleet ? [...this.fleet.candidates()] : null
    const candidatesKey = candidates && JSON.stringify(candidates)
    const heavyStats =
      !this.sentHeavyStats ||
      Date.now() - this.sentHeavyStats.at >= HEAVY_STATS_INTERVAL_MS
        ? (this.heavyStatsProvider?.() ?? null)
        : null
    // The computation time alone never counts as a change.
    const heavyStatsKey =
      heavyStats && JSON.stringify({ ...heavyStats, computedAt: 0 })
    const sendHeavyStats =
      heavyStats !== null && heavyStatsKey !== this.sentHeavyStats?.key
    // A state that the server cannot read never costs the machine its heartbeat.
    const states = this.withoutStates ? null : (this.sessionStates?.() ?? null)
    this.withoutStates = false
    const result = await api.machineHeartbeat(this.id, this.credential!, {
      ...(states ? { sessionStates: states.sessions } : {}),
      sampledAt: sample.sampledAt,
      ...(processes !== undefined ? { processes } : {}),
      ...(candidates && candidatesKey !== this.sentCandidates
        ? { stopCandidates: candidates }
        : {}),
      ...(sendHeavyStats ? { heavyStats } : {}),
      ...(checkouts && checkoutsKey !== this.sentCheckouts ? { checkouts } : {}),
      ...(publishSnapshot ? { snapshot: sample } : {}),
      ...(changedFacts ? { facts } : {}),
      ...(t3Changed ? t3Fields : {}),
      ...(inventoryChanged ? { inventories } : {}),
    }).catch((error: unknown) => {
      this.lastHeartbeatError = error instanceof Error ? error.message : 'Machine heartbeat failed.'
      this.withoutStates =
        states !== null && /\bInvalid\b/.test(this.lastHeartbeatError)
      throw error
    })
    this.lastHeartbeatAcknowledgedAt = Date.now()
    this.lastHeartbeatError = null
    if (result.sessionStates) states?.answered(result.sessionStates)
    if (t3Changed) this.publishedT3Signature = t3Signature
    if (toolsChanged) this.publishedToolsSignature = toolsSignature
    if (processes !== undefined) this.observer?.sentSet(processes)
    if (candidatesKey) this.sentCandidates = candidatesKey
    if (checkoutsKey) this.sentCheckouts = checkoutsKey
    if (result.claimsVersion) this.onClaimsVersion?.(result.claimsVersion)
    if (heavyStatsKey)
      this.sentHeavyStats = { key: heavyStatsKey, at: Date.now() }
    if (result.commands?.length) this.fleet?.onCommands(result.commands)
    this.draining = result.draining
    this.repositories = result.repositories
    if (result.acceptedT3Executions?.length && this.onAcceptedT3Executions) {
      try {
        await this.onAcceptedT3Executions(result.acceptedT3Executions)
      } catch (error) {
        this.log(
          `Failed handling accepted T3 executions: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }
    if (publishSnapshot) this.sampler.publishedSnapshot(sample)
    this.facts = facts
    this.inventories = inventories
    if (inventoryChanged) this.lastInventoryPublished = inventories.refreshedAt
    this.lastTick = Date.now()
  }

  /** What `daemon status` shows; a failing scan is a failure to publish the process list. */
  get heartbeatStatus() {
    return {
      lastAcknowledgedAt: this.lastHeartbeatAcknowledgedAt,
      error: this.lastHeartbeatError ?? this.observer?.scanFailure ?? null,
    }
  }

  /** Main checkouts of registered repositories found on this machine. */
  get checkouts(): string[] {
    return this.inventories?.checkouts.map((checkout) => checkout.path) ?? []
  }

  /** Sends a cleanup report once the machine is enrolled. */
  async sendCleanupReport(report: CleanupReport) {
    const api = this.api()
    if (!api?.cleanupReport || !this.credential || !this.enrolled)
      throw new Error('Machine is not enrolled.')
    await api.cleanupReport(this.id, this.credential, report)
  }

  async settle() {
    await this.pending?.catch(() => undefined)
  }
}
