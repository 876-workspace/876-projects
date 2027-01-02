import { installingPackages } from './launch/packages.js'
import { createRetryAfterFetch } from './retry-after.js'
import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { availableParallelism, hostname } from 'node:os'
import { dirname, join } from 'node:path'

import {
  createDaemonHttpApi,
  daemonPaths,
  DAEMON_PROTOCOL,
} from '@876/projects/agent-daemon'

import type { FleetStatus } from '@876/projects'
import { cliClientIdentity } from '../version.js'
import { resolveLockHttp } from './operation-lock.js'
import { guardBinDir, installGuardBin } from './guard-bin.js'
import { hostEnvironmentFromProcess } from '../env.js'
import { createUsageDependencies } from './usage-preflight.js'
import { createKeepAliveDeps } from './keepalive-command.js'
import {
  KEEPALIVE_TICK_MS,
  collectAccountModels,
  createKeepAliveRunner,
} from './keepalive.js'
import {
  collectUsageSnapshot,
  usageWakeDelay,
  wakeChangedSignIns,
  type UsageReaderState,
} from './usage-snapshot.js'
import { createBucketMap, readBucketOverrides } from './buckets.js'
import {
  createLocalAccountQuotaChecker,
  evaluateAccountQuota,
} from './wait-health.js'

import {
  createDaemonApi,
  resolveDaemonCredentials,
  type DaemonApi,
} from './api.js'
import { createLaunchProjectsClient } from '../projects.js'
import { createTranscriptAttacher } from './taps/attach.js'
import { createMirror, type Mirror } from './mirror/mirror.js'
import { createSessionList } from './mirror/sessions.js'
import { createClaudeSource } from './mirror/sources/claude.js'
import { createLiveViewRun, readLiveMachine } from './mirror/live-view-run.js'
import { createToolReader } from '../check-live-view.js'
import {
  createObserverRetryState,
  type ObserverRetryState,
} from './taps/observer-retry.js'
import { ObserverTokens } from './taps/observer-tokens.js'
import { readAccountsConfig, syncAccountsToApi } from './accounts.js'
import { createChangeThrottle } from './poll-backoff.js'
import { startSessionUpdateFlush } from './session-update-flush.js'
import { supersedeSessionUpdate } from '../session-updates.js'
import type { DetectedPlan } from './plan-label.js'
import { importProfiles, legacyProfilesPath } from './import-profiles.js'
import { machineConfig, machineId } from './machine.js'
import { MachineMonitor, readMachineCredential } from './machine-monitor.js'
import { RexClient } from '../runtimes/rex-client.js'
import { RexForwarder } from '../runtimes/rex-forwarder.js'
import { scanPidRegistry } from './watcher.js'
import { LocalPathIndex } from './path-index.js'
import { collectCheckoutReports } from './uncommitted.js'
import { ProcessObserver } from './observer.js'
import {
  activeDelegationsOf,
  handleDelegationExit,
  handleRexExit,
} from './launch/exit.js'
import {
  resolveDelegationApi,
  startDelegation,
  type DelegationApi,
  type DelegationContext,
} from './delegations.js'
import { endNotStoredLine, markLaunchFailed } from './launch-confirmation.js'
import {
  machineCommandHandler,
  startCommandChannel,
  resumeLauncher,
} from './command-channel.js'
import { createDelegateStarter } from './delegate-start.js'
import { runRemoteHeavyJob } from './remote-job.js'
import { cachedSessions, CleanupService, sweepLeftovers } from './cleanup.js'
import { readProcfs } from './observer.js'
import { createSessionArtifacts } from './session-artifacts.js'
import { createLaunchTap } from './launch-tap.js'
import { ServerAdmission } from './admission-board.js'
import { DEFAULT_TIMING, Engine, type EngineOptions } from './engine.js'
import {
  cancelT3Delegation,
  matchT3ThreadByCwd,
  stopT3Thread,
} from './runtimes/t3.js'
import { Journal } from './journal.js'
import { acquireLock, ownsDaemonLock, readLock, releaseDaemon } from './lock.js'
import { Outbox } from './outbox.js'
import { envFileDir, sweepEnvFiles } from '../runtimes/env-files.js'
import { createDaemonNoticesCache } from './notices.js'
import { clampWait, startServer, RequestError } from './server.js'
import { Costs } from './costs.js'
import { ProcScanner } from './proc-scan.js'
import { HeavyQueue, heavyConcurrencyLimit, type Capacity } from './queue.js'
import {
  createLocalToolsRefresher,
  execCommandRunner,
  heavyQueueLock,
  readRefreshRecord,
  recordRestartAttempt,
  startLocalToolsRefresh,
} from './local-tools-refresh.js'
import { createRestartSpawner, maybeRestart } from './self-restart.js'
import { readInstalledTools } from './tools-status.js'
import {
  eight76Launcher,
  localToolsPin,
  localToolsRepo,
  localToolsSource,
} from '../local-tools-paths.js'
import { matchCommandArgv, tryLoadSignatures } from '../guard/signatures.js'
import {
  resolveOfflineExecutionId,
  syncOfflineExecutions,
} from './offline-executions.js'

const LOG_ROTATE_BYTES = 5 * 1024 * 1024
const LOG_KEPT = 2

/** How often a signed-out account's sign-in file is checked for a change. */
const SIGN_IN_CHECK_MS = 15_000

/** Appends to `daemon.log`, rotating at 5 MB and keeping two old files. */
export function createLogger(file: string, now: () => number = Date.now) {
  return async (message: string) => {
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 })
      const size = await stat(file).then(
        (info) => info.size,
        () => 0
      )
      if (size > LOG_ROTATE_BYTES) {
        for (let index = LOG_KEPT; index > 1; index--)
          await rename(`${file}.${index - 1}`, `${file}.${index}`).catch(
            () => undefined
          )
        await rename(file, `${file}.1`)
      }
      await appendFile(file, `${new Date(now()).toISOString()} ${message}\n`, {
        mode: 0o600,
      })
    } catch {
      /* Logging must never take the daemon down. */
    }
  }
}

/** Milliseconds from `PROJECTS_LEFTOVER_GRACE_MS`, or null (default) when unset or not a positive number. */
export function parseLeftoverGraceMs(
  raw: string | undefined,
  warn: (message: string) => void = () => undefined
): number | null {
  if (raw === undefined || raw.trim() === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) {
    warn(
      `ignoring PROJECTS_LEFTOVER_GRACE_MS=${JSON.stringify(raw)}: expected a positive number of milliseconds`
    )
    return null
  }
  return Math.trunc(value)
}

export type RunDaemonOptions = {
  homeDir: string
  env?: Record<string, string | undefined>
  version: string
  commit?: string
  /** Defaults to the stored credentials; tests inject a fake. */
  api?: () => DaemonApi | null
  /** Defaults to the stored credentials; tests inject fakes. */
  delegationApi?: DelegationApi
  /** Preflight probes for managed delegations; tests inject fakes. */
  probes?: DelegationContext['probes']
  usage?: DelegationContext['usage']
  /** Defaults to the real Rex server; tests inject a fake. */
  rexClient?: RexClient
  timing?: EngineOptions['timing']
  readMeminfo?: EngineOptions['readMeminfo']
  readPressure?: EngineOptions['readPressure']
  /** Give each worker its own systemd scope; the installed daemon turns this on. */
  workerScopes?: boolean
  /** Most managed workers at once; the installed daemon passes the machine's limit. */
  maxWorkers?: number
  /** Memory cap for each worker's scope; machine.json `workerMemoryMaxMb` overrides it. */
  workerMemoryMaxMb?: number
  /** The built guard script (`dist/guard.sh`); with it, workers' heavy commands go through the heavy queue. */
  guardScript?: string
  heavyCapacity?: () => Promise<Capacity>
  heavyScan?: ProcScanner
}

function resolveHeavyWho(
  executionId?: string,
  role?: string,
  runId?: string
): string | undefined {
  if (role && executionId && runId)
    return `${role} (${executionId}, run ${runId})`
  if (role && executionId) return `${role} (${executionId})`
  if (executionId && runId) return `${executionId} (run ${runId})`
  if (executionId) return executionId
  if (role) return role
  return undefined
}
export type RunningDaemon = {
  /** Resolves once the daemon has stopped (shutdown request or `stop()`). */
  stopped: Promise<void>
  stop(): Promise<void>
}

/**
 * Runs the daemon in this process. Returns null when another instance holds
 * the lock, so a second `daemon run` ends without doing anything.
 */
export async function runDaemon(
  options: RunDaemonOptions
): Promise<RunningDaemon | null> {
  const paths = daemonPaths(options.homeDir, options.env)
  await mkdir(paths.runs, { recursive: true, mode: 0o700 })
  if (!(await acquireLock(paths.lock))) return null
  const owner = await readLock(paths.lock)
  if (owner?.pid !== process.pid) return null
  const ownsLock = () => ownsDaemonLock(paths.lock, owner)
  const log = createLogger(paths.log)
  const startedAt = Date.now()
  const id = await machineId(options.homeDir)
  const observerTokens = options.api ? undefined : new ObserverTokens()
  let stored: DaemonApi | null = null
  if (!options.api) {
    const credentials = await resolveDaemonCredentials(options.homeDir)
    const fetcher = createRetryAfterFetch()
    stored = credentials
      ? createDaemonApi(
          createDaemonHttpApi({
            ...credentials,
            client: cliClientIdentity(),
            fetch: fetcher,
          }),
          credentials.userId,
          {
            launch: createLaunchProjectsClient(
              {
                baseUrl: credentials.baseUrl,
                organizationId: credentials.organizationId,
              },
              { credential: credentials.credential, fetch: fetcher }
            ),
            tokens: observerTokens,
            machineToken: async () => {
              const held = await readMachineCredential(options.homeDir)
              return held?.machineId === id ? held.credential : null
            },
            onHeartbeatDowngrade: (dropped, refusal) =>
              void log(
                `machine heartbeat: the server does not accept ${dropped.join(', ')} yet, so the heartbeat was sent without it (${refusal}). Update Projects to restore these facts.`
              ),
          }
        )
      : null
  }
  const api = options.api ?? (() => stored)
  let outbox!: Outbox
  let running!: Engine
  let rex!: RexForwarder
  const delegationApi = async () =>
    options.delegationApi ?? (await resolveDelegationApi(options.homeDir))
  const quotaHost = {
    ...hostEnvironmentFromProcess({ ...process.env, ...options.env }),
    homeDir: options.homeDir,
  }
  if (
    Object.keys((await readAccountsConfig(options.homeDir)).instances)
      .length === 0 &&
    (await stat(legacyProfilesPath(quotaHost)).catch(() => null))
  ) {
    await importProfiles(quotaHost)
    await log('Imported launch profiles into local installs.')
  }
  const quotaDeps = async () => {
    if (options.usage) return options.usage
    const connection = await delegationApi().catch(() => null)
    return createUsageDependencies({
      host: quotaHost,
      machineId: id,
      projects: connection?.projects,
      organizationId: connection?.organizationId,
    })
  }
  const accountReports = createChangeThrottle({})
  const accountResults = new Map<string, unknown>()
  const syncEnrolledAccounts = async (
    machineId: string,
    salt: string | null,
    detectedPlans?: Record<string, DetectedPlan>
  ) => {
    const client = api()
    if (!client?.upsertAccount || !client?.upsertAccountInstance) return
    const fleet = (await machineConfig(options.homeDir)).fleet
    // Unchanged accounts are not resent more than once a minute.
    const upsert = async <T>(
      kind: string,
      input: {
        accountRef: string
        configLocation?: string
        lastSeenAt?: number | null
      },
      send: () => Promise<T | null>
    ): Promise<T | null> => {
      const key = `${kind}:${input.accountRef}:${input.configLocation ?? ''}`
      const { lastSeenAt: _seen, ...payload } = input
      const previous = accountResults.get(key) as T | undefined
      if (previous && !accountReports.shouldSend(key, payload)) return previous
      const result = await send()
      if (result) {
        accountReports.sent(key, payload)
        accountResults.set(key, result)
      }
      return result
    }
    await syncAccountsToApi({
      homeDir: options.homeDir,
      machineId,
      salt,
      readSignInFiles: fleet?.readSignInFiles,
      showAccountNames: fleet?.showAccountNames,
      detectedPlans,
      host: quotaHost,
      log: (message) => void log(message),
      now: Math.floor(Date.now() / 1000),
      upsertAccount: (input) =>
        upsert('account', input, () => client.upsertAccount!(input)),
      upsertInstance: (input) =>
        upsert('instance', input, () => client.upsertAccountInstance!(input)),
    })
  }
  const quotaStop = new AbortController()
  const quotaReaders: UsageReaderState = new Map()
  let quotaRefresh: Promise<unknown> | undefined
  let quotaNextReadAt: number | null = null
  const refreshQuota = () => {
    quotaRefresh ??= (async () => {
      const usage = await quotaDeps()
      await usage.ledger.read()
      const { nextReadAt, detectedPlans, detectedPlansChanged } =
        await collectUsageSnapshot(usage, {
          signal: quotaStop.signal,
          readerState: quotaReaders,
          runtimeDir: paths.dir,
          record: true,
        })
      quotaNextReadAt = nextReadAt
      if (
        !quotaStop.signal.aborted &&
        detectedPlansChanged &&
        machine.accountRefSalt
      ) {
        await syncEnrolledAccounts(
          id,
          machine.accountRefSalt,
          detectedPlans
        ).catch((err) => {
          void log(
            `Account plan sync after quota refresh failed: ${err instanceof Error ? err.message : String(err)}`
          )
        })
      }
      if (!quotaStop.signal.aborted) {
        await running?.checkRunningWorkersQuota()
      }
    })()
      .catch((error) => log(`Quota refresh failed: ${String(error)}`))
      .finally(() => {
        quotaRefresh = undefined
      })
  }
  // Keep-alive pings run after each usage collection, never beside themselves.
  const keepAlive = createKeepAliveRunner(
    async () => {
      const connection = await delegationApi().catch(() => null)
      return createKeepAliveDeps({
        host: quotaHost,
        usage: await quotaDeps(),
        stateDir: paths.dir,
        projects: connection?.projects,
        organizationId: connection?.organizationId,
        userId: connection?.userId ?? undefined,
        log: (message) => void log(message),
      })
    },
    { log: (message) => void log(message) }
  )
  let keepAliveLast = 0
  const tickKeepAlive = () => {
    if (Date.now() - keepAliveLast < KEEPALIVE_TICK_MS * 0.8) return
    keepAliveLast = Date.now()
    void keepAlive.tick()
  }
  const attacher = createTranscriptAttacher({
    homeDir: options.homeDir,
    outbox: () => outbox,
    api: delegationApi,
    observerTokens,
    isManaged: (pid) =>
      running
        ?.processes()
        .some(
          (proc) =>
            proc.pid === pid &&
            proc.managed &&
            (proc.phase === 'running' || proc.phase === 'queued')
        ) ?? false,
    warn: (message) => void log(`warning: ${message}`),
  })
  const observer: ProcessObserver = new ProcessObserver({
    homeDir: options.homeDir,
    links: {
      executionOf: (pid, startTime) =>
        running?.executionOf(pid, startTime) ?? null,
      threadOf: (pid, startTime) => running?.threadOf(pid, startTime) ?? null,
    },
    onScan: (scan) => attacher.reconcile(scan),
    onStop: () => attacher.stop(),
  })
  const machineLabel = await machineConfig(options.homeDir)
    .then((cfg) => cfg.label)
    .catch(() => hostname())
  const { signatures, warning: signatureWarning } = await tryLoadSignatures(
    options.homeDir
  )
  if (signatureWarning) void log(`warning: ${signatureWarning}`)
  const costs = new Costs(join(paths.dir, 'costs.json'))
  await costs.load()
  const heavyScanner =
    options.heavyScan ??
    (options.heavyCapacity
      ? undefined
      : new ProcScanner({
          homeDir: options.homeDir,
          selfPid: process.pid,
          links: {
            executionOf: (pid, startTime) =>
              running.executionOf(pid, startTime),
          },
        }))
  const heavy = new HeavyQueue({
    costs,
    machine: () => machineLabel,
    capacity: options.heavyCapacity,
    scanner: heavyScanner,
    matchSignature: (argv) => {
      const match = matchCommandArgv(argv, { signatures })
      return match ? { jobClass: match.jobClass, key: match.key } : null
    },
    activity: async (id, text, isRunning) => {
      // An older activity line still held must not arrive after this one.
      await supersedeSessionUpdate(options.homeDir, id, ['activity']).catch(
        () => undefined
      )
      await api()?.activity?.(id, text, isRunning)
    },
    warn: (message) => void log(message),
  })
  const journal = new Journal(paths)
  const sessions = cachedSessions(async (executionId) => {
    const session = await api()?.session(executionId)
    return session ? { endedAt: session.endedAt, runId: session.runId } : null
  })
  const state = await journal.load()
  const cleanup: CleanupService = new CleanupService({
    homeDir: options.homeDir,
    runsDir: paths.runs,
    dir: paths.dir,
    entries: () => Object.values(state.entries),
    repositories: () => machine.checkouts,
    sessions,
    read: () => readProcfs(),
    report: (report) => machine.sendCleanupReport(report),
    recordOnBinding: (executionId, action) =>
      outbox.enqueue(`cleanup:${executionId}:${Date.now()}`, executionId, {
        kind: 'runtime-update',
        body: {
          metadata: {
            cleanup: {
              at: Date.now(),
              target: action.target,
              reason: action.reason,
            },
          },
        },
      }),
    log: (message) => void log(message),
  })
  const runMachineCommands = machineCommandHandler(
    {
      cleanup: (runId, commandId) => cleanup.pass('run', runId, commandId),
      stop: (pid, startTime, requestedBy, commandId) =>
        cleanup.stopProcess(pid, startTime, requestedBy, commandId),
    },
    (message) => void log(message)
  )
  // Claims and other checkouts' uncommitted paths, cached for the edit check.
  const pathIndex = new LocalPathIndex({
    machineId: id,
    fetchIndex: async () => (await api()?.pathIndex?.()) ?? null,
    serverCheck: async (sessionId, input) =>
      (await api()?.pathCheck?.(sessionId, input)) ?? null,
  })
  const machine: MachineMonitor = new MachineMonitor(
    options.homeDir,
    id,
    api,
    observer,
    {
      checkouts: (processes) =>
        collectCheckoutReports({ roots: machine.checkouts, processes }),
      onClaimsVersion: (version) => void pathIndex.onVersion(version),
      heavy: () => heavy.liveSnapshot(),
      heavyStats: () => costs.machineStats(7),
      fleet: {
        candidates: () => cleanup.candidates,
        onCommands: (commands) => void runMachineCommands(commands),
      },
      log: (message) => void log(message),
      sessionStates: () => mirror.heartbeat(),
      readAccountModels: () => collectAccountModels(quotaHost, paths.dir),
      onAcceptedT3Executions: async (accepted) => {
        let queued = false
        for (const item of accepted) {
          try {
            const stopped = await stopT3Thread({
              homeDir: options.homeDir,
              executionId: item.executionId,
              threadRef: item.threadRef,
              runRef: item.runRef,
              environmentUrl: item.environmentUrl,
              log: (message) => void log(message),
            })
            if (stopped) {
              await outbox.enqueue(
                `ru:${item.executionId}:t3-stopped`,
                item.executionId,
                {
                  kind: 'runtime-update',
                  body: { metadata: { t3Stopped: true } },
                }
              )
              queued = true
            }
          } catch (error) {
            void log(
              `warning: t3 thread stop failed for ${item.executionId}: ${error instanceof Error ? error.message : String(error)}`
            )
          }
        }
        if (queued) void outbox.flush()
      },
      onEnrolled: async (enrolled) => {
        await syncEnrolledAccounts(
          enrolled.machineId,
          enrolled.accountRefSalt
        ).catch((err) => {
          void log(
            `Account sync after enrollment failed: ${err instanceof Error ? err.message : String(err)}`
          )
        })
      },
    }
  )
  const mirror: Mirror = createMirror({
    sources: [
      createClaudeSource({
        memoryDir: join(options.homeDir, '.876', 'mirror'),
      }),
    ],
    sessions: createSessionList({
      homeDir: options.homeDir,
      entries: () => Object.values(state.entries),
    }),
    send: async (sessions) => {
      const held = await readMachineCredential(options.homeDir)
      const client = api()
      if (!held || held.machineId !== id || !client?.sessionStates)
        return { error: 'no-credentials' }
      return client.sessionStates(id, held.credential, { sessions })
    },
    endSession: async (executionId, end) => {
      await outbox.enqueue(`mirror-end:${executionId}`, executionId, {
        kind: 'end-session',
        body: end,
      })
    },
    rebind: async ({ binding }) => {
      await outbox.enqueue(
        `bind:${binding.executionId}`,
        binding.executionId,
        {
          kind: 'bind',
          body: {
            provider: binding.threadRef ? 't3' : '876-daemon',
            authority: binding.managed ? 'projects' : 'observed',
            pid: binding.pid,
            pidStartTime: binding.startTime,
            machineId: id,
            ...(binding.threadRef ? { threadRef: binding.threadRef } : {}),
          },
        },
        true
      )
    },
    log: (message) => void log(message),
  })
  /** Set once the notice cache exists. */
  let clearNotices: () => void = () => {}
  outbox = new Outbox(
    paths.outbox,
    async (op) => {
      // Offline recipes retain their local label after Projects registers an
      // execution. Resolve at delivery time so the original events survive.
      if (op.key.startsWith('rex:') && op.executionId.startsWith('offline-')) {
        const executionId = await resolveOfflineExecutionId(
          options.homeDir,
          op.executionId,
          options.env ?? {}
        )
        if (!executionId)
          return {
            ok: false,
            retry: true,
            message: 'Offline Rex execution has not synced.',
          }
        op = { ...op, executionId }
      }
      return (
        (await api())?.deliver(op) ?? {
          ok: false,
          retry: true,
          message: 'No Projects credentials.',
        }
      )
    },
    {
      now: Date.now,
      warn: (message) => void log(`warning: ${message}`),
      onError: (message) => {
        if (message && message !== lastApiError)
          void journal.append([
            { ts: Date.now(), type: 'sync.failed', message },
          ])
        lastApiError = message
      },
      onDelivered: (op, result) => {
        // A worker's report or end makes a notice for its parent: ask again.
        if (op.kind === 'report' || op.kind === 'end-session') clearNotices()
        void running.onDelivered(op, { ok: true, ...result })
      },
      onObserverGone: (executionId, observerId) =>
        running.onObserverGone(executionId, observerId),
    }
  )
  let lastApiError: string | null = null
  await outbox.load()
  await sweepEnvFiles(envFileDir(options.homeDir))
  const leftoverGraceMs = parseLeftoverGraceMs(
    options.env?.PROJECTS_LEFTOVER_GRACE_MS ??
      process.env.PROJECTS_LEFTOVER_GRACE_MS,
    (message) => void log(message)
  )
  const timing = {
    ...(leftoverGraceMs === null ? {} : { leftoverGraceMs }),
    ...options.timing,
  }
  const admission = new ServerAdmission({
    api,
    homeDir: options.homeDir,
    machineId: id,
    log: (message) => void log(message),
  })
  const admissionContext = async () => {
    if (!running) throw new Error('daemon is still starting')
    return running.admissionContext()
  }
  rex = new RexForwarder({
    client: options.rexClient ?? new RexClient(),
    outbox,
    machineId: id,
    api: () => api(),
    homeDir: options.homeDir,
    launchTap: createLaunchTap,
    observerTokens,
    revokeObserverCredential: async (credentialId) => {
      const resolved = await delegationApi()
      const revoked =
        await resolved?.launch.revokeObserverCredential(credentialId)
      if (revoked?.error) throw new Error(revoked.error)
    },
    refreshDelegationToken: async (...args) => {
      const resolved = await delegationApi()
      return resolved
        ? resolved.launch.refreshDelegationToken(...args)
        : { data: null, error: 'No Projects credentials.' }
    },
    delegations: activeDelegationsOf(() => running),
    stateFile: join(paths.dir, 'rex-forwarder.json'),
    registrations: async () =>
      (await scanPidRegistry(options.homeDir)).flatMap((entry) =>
        entry.rexBlock && entry.executionId
          ? [
              [
                entry.rexBlock,
                entry.executionId,
                {
                  nativeRef: entry.nativeRef,
                  ...(entry.configDir ? { configDir: entry.configDir } : {}),
                },
              ] as const,
            ]
          : []
      ),
    log: (message) => void log(message),
    onTerminal: async (executionId, terminal) => {
      const api = await delegationApi()
      if (api)
        await handleRexExit({
          ...delegationContext(api),
          executionId,
          terminal,
          queueReport: (report) =>
            outbox.enqueue(`report:${report.sourceRef}`, executionId, {
              kind: 'report',
              body: report,
            }),
        })
    },
    sweepLeftovers: (pid, maxAgeSeconds) =>
      sweepLeftovers({
        pid,
        maxAgeSeconds,
        graceMs: timing.leftoverGraceMs ?? DEFAULT_TIMING.leftoverGraceMs,
        readTable: () => readProcfs(),
      }),
    admission: admission.runtimeAdmission(admissionContext),
  })
  machine.rexFacts = () => rex.facts
  const noticesCache = createDaemonNoticesCache(delegationApi)
  clearNotices = () => noticesCache.clear()
  const delegationContext = (api: DelegationApi) => ({
    api,
    engine: running,
    homeDir: options.homeDir,
    env: options.env,
    probes: options.probes,
    usage: options.usage,
    observerTokens,
    recordRexLaunch: (
      blockRef: string,
      executionId: string,
      pid: number | null,
      deadlineAt?: number,
      metadata?: import('../runtimes/rex-forwarder.js').RexLaunchMetadata
    ) => rex.recordLaunch(blockRef, executionId, pid, deadlineAt, metadata),
    workerMemoryMaxMb,
    log: (message: string) => void log(message),
  })
  const directObserverRetries = new Map<string, ObserverRetryState>()
  const workerMemoryMaxMb =
    (await machineConfig(options.homeDir)).workerMemoryMaxMb ??
    options.workerMemoryMaxMb
  const guardBin = options.guardScript
    ? await installGuardBin(guardBinDir(options.homeDir), options.guardScript)
        .then(() => guardBinDir(options.homeDir))
        .catch((error: unknown) => {
          void log(
            `could not install the heavy-command guard: ${String(error)}`
          )
          return undefined
        })
    : undefined
  const readTools = createToolReader({
    homeDir: options.homeDir,
    entries: () => Object.values(state.entries),
  })
  const liveViewRun = createLiveViewRun({
    tools: async () => (await readTools()).tools,
    live: async (after) => {
      const connection = await delegationApi()
      if (!connection) throw new Error('no-credentials')
      return readLiveMachine(connection, id, after)
    },
    stateFile: join(options.homeDir, '.876', 'mirror', 'live-view-check.json'),
    log: (message) => void log(message),
  })
  running = new Engine({
    homeDir: options.homeDir,
    paths,
    machineId: id,
    machineLabel: (await machineConfig(options.homeDir)).label,
    machine,
    admission,
    externalWorkers: () => rex.runningCount(),
    externalBoardWorkers: () => rex.running(),
    state,
    journal,
    outbox,
    api,
    log: (message) => void log(message),
    tap: {
      ...(observerTokens ? { observerTokens } : {}),
      registerObserver: async (input) => {
        const key =
          input.executionId ??
          input.adapterInstanceId ??
          input.externalSessionId
        let retry = directObserverRetries.get(key)
        if (!retry) {
          retry = createObserverRetryState()
          directObserverRetries.set(key, retry)
        }
        if (!retry.canAttempt()) return null
        const resolved = await delegationApi().catch(() => null)
        if (!resolved) return null
        try {
          const registered = await resolved.launch.registerObserver(input)
          if (registered.error || !registered.data) {
            const reason = registered.error ?? 'unknown error'
            const { shouldLog } = retry.recordFailure(reason)
            if (shouldLog) {
              void log(
                `warning: observer registration failed for ${key}: ${reason}`
              )
            }
            return { refused: reason }
          }
          if (retry.recordSuccess().recovered)
            void log(`observer registration recovered for ${key}`)
          directObserverRetries.delete(key)
          return { id: registered.data.id }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          const { shouldLog } = retry.recordFailure(reason)
          if (shouldLog) {
            void log(
              `warning: observer registration failed for ${key}: ${reason}`
            )
          }
          return { refused: reason }
        }
      },
      revokeObserverCredential: async (credentialId) => {
        const resolved = await delegationApi().catch(() => null)
        await resolved?.launch
          .revokeObserverCredential(credentialId)
          .catch(() => undefined)
      },
    },
    mirrored: (executionId) => mirror.reports(executionId),
    onLaunchWaiting: (accountRef) => void keepAlive.launchWaiting(accountRef),
    sessionArtifacts: createSessionArtifacts({
      homeDir: options.homeDir,
      api,
    }),
    timing,
    readMeminfo: options.readMeminfo,
    readPressure: options.readPressure,
    ...(workerMemoryMaxMb !== undefined ? { workerMemoryMaxMb } : {}),
    ...(guardBin ? { guardBinDir: guardBin } : {}),
    workerScopes: options.workerScopes ?? false,
    maxWorkers:
      options.maxWorkers ?? heavyConcurrencyLimit(availableParallelism()),
    maxWorkersProvider: async () =>
      (await machineConfig(options.homeDir)).maxWorkers ??
      options.maxWorkers ??
      heavyConcurrencyLimit(availableParallelism()),
    resolveT3Thread: (cwd) =>
      matchT3ThreadByCwd(options.homeDir, cwd, {
        log: (message) => void log(message),
      }),
    onModelTurnSucceeded: async ({ launch }, observedAt) => {
      if (!launch?.harness || !launch.accountRef || !launch.model) return
      const usage = await quotaDeps()
      const bucket = (usage.buckets ?? createBucketMap()).bucketOf(
        launch.harness,
        launch.model
      )
      await usage.ledger.recordSuccessfulTurn(
        {
          harnessKey: launch.harness,
          accountRef: launch.accountRef,
          bucket,
        },
        observedAt
      )
    },
    checkAccountQuota: options.usage
      ? async (scope) => {
          const [rows, routes] = await Promise.all([
            options.usage!.ledger.cached(),
            options.usage!.ledger.routes(),
          ])
          if (rows.length === 0 && routes.length === 0)
            return { exhausted: false }
          const buckets =
            options.usage!.buckets ??
            createBucketMap(readBucketOverrides(options.homeDir))
          return evaluateAccountQuota(
            rows,
            routes,
            scope,
            Math.floor(Date.now() / 1000),
            buckets
          )
        }
      : createLocalAccountQuotaChecker(options.homeDir),
    onManagedExit: async (entry, classification, outputTail, report) => {
      if (!entry.executionId) return
      directObserverRetries.delete(entry.executionId)
      const api = await delegationApi()
      if (api)
        await handleDelegationExit({
          ...delegationContext(api),
          executionId: entry.executionId,
          classification,
          outputTail,
          report,
        })
    },
    onStartupFailure: async (entry, classification, outputTail) => {
      if (!entry.executionId) return false
      const api = await delegationApi()
      return api
        ? handleDelegationExit({
            ...delegationContext(api),
            executionId: entry.executionId,
            classification,
            outputTail,
            startup: true,
          })
        : false
    },
    onStartupEvidence: async (entry, classification, outputTail) => {
      if (!entry.executionId) return
      const api = await delegationApi()
      if (api)
        await handleDelegationExit({
          ...delegationContext(api),
          executionId: entry.executionId,
          classification,
          outputTail,
          evidenceOnly: true,
        })
    },
  })
  /** Delegations being prepared, before the engine knows about their launch. */
  let startingDelegations = 0
  const beginDelegation: typeof startDelegation = async (context) => {
    startingDelegations += 1
    try {
      return await startDelegation(context)
    } catch (error) {
      // A start that throws is a refused launch too; its execution must end.
      const stored = await markLaunchFailed(
        context.api,
        context.executionId,
        null,
        error instanceof Error ? error.message : String(error)
      )
      if (!stored.ok && error instanceof Error)
        error.message = `${error.message} ${endNotStoredLine(context.executionId, stored.error)}`
      throw error
    } finally {
      startingDelegations -= 1
    }
  }
  const delegateStarter = createDelegateStarter({
    host: {
      ...hostEnvironmentFromProcess({ ...process.env, ...options.env }),
      homeDir: options.homeDir,
    },
    machineLabel: async () => (await machineConfig(options.homeDir)).label,
    log: (message) => void log(message),
    onStarted: (blockRef, executionId, pid) =>
      rex.recordLaunch(blockRef, executionId, pid),
  })
  let finish!: () => void
  const commandChannel = startCommandChannel({
    api,
    machineId: id,
    ownsLock,
    prepare: () => machine.tick(),
    // Workers starting, ending or changing phase send the poll back to 5 s.
    activitySignature: () =>
      running
        ? running
            .processes()
            .map(
              (process) =>
                `${process.executionId ?? process.pid}:${process.phase}`
            )
            .sort()
            .join(',')
        : '',
    isDraining: () => machine.isDraining,
    log: (message) => void log(message),
    launchResume: resumeLauncher(async (executionId) => {
      const session = await api()?.wholeSession(executionId)
      const resume = session?.runtime?.metadata?.resume as
        { cwd: string; command: string[] } | undefined
      return resume ? { ...resume, parent: session?.parentId } : null
    }),
    runHeavyJob: (command, signal, onStarted) =>
      runRemoteHeavyJob(
        {
          id: command.id,
          ...command.payload,
        },
        {
          homeDir: options.homeDir,
          queue: heavy,
          repositories: machine.registeredRepositories,
          signal,
          onStarted,
          log: (message) => void log(message),
        }
      ),
    startDelegation: async (command) => {
      await machine.tick()
      const refused = (kind: string, error: string) => ({
        ok: false as const,
        executionId: command.payload.executionId,
        kind,
        error,
      })
      if (machine.isDraining)
        return refused(
          'machine-draining',
          'Machine is draining; new managed launches are refused.'
        )
      const resolvedApi = await delegationApi()
      if (!resolvedApi)
        return refused('invalid-credentials', 'No Projects credentials.')
      startingDelegations += 1
      try {
        return await delegateStarter.start(resolvedApi, command.payload)
      } finally {
        startingDelegations -= 1
      }
    },
    cancelExecution: async (command) =>
      // A start that still waits or installs has no process to stop yet.
      (await delegateStarter.cancel(command.payload.executionId)) ||
      (await running.cancel(
        command.payload.executionId,
        command.payload.reason
      )) ||
      (await rex.cancel(command.payload.executionId, command.payload.reason)) ||
      (await cancelT3Delegation(command.payload.executionId, {
        homeDir: options.homeDir,
        log: (message) => void log(message),
      })),
  })
  const stopped = new Promise<void>((resolve) => (finish = resolve))
  let stopping: Promise<void> | null = null
  let stopLocalTools: () => void = () => {}
  let stopOfflineSync: () => void = () => {}
  let stopSessionUpdates: () => void = () => {}
  let quotaTimer: ReturnType<typeof setTimeout> | undefined
  let stopSignInChecks: () => void = () => {}
  let offlineSync: Promise<boolean | void> | undefined
  const tickOffline = () => {
    offlineSync ??= syncOfflineExecutions(
      options.homeDir,
      (message) => void log(message),
      {
        env: options.env ?? {},
        api: options.delegationApi,
        background: true,
      }
    )
      .catch((error: unknown) =>
        log(`Offline execution sync failed: ${String(error)}`)
      )
      .finally(() => {
        offlineSync = undefined
      })
  }
  const stop = () =>
    (stopping ??= (async () => {
      try {
        stopOfflineSync()
        stopSessionUpdates()
        clearTimeout(quotaTimer)
        keepAlive.stop()
        stopSignInChecks()
        quotaStop.abort()
        stopLocalTools()
        commandChannel.stop()
        cleanup.stop()
        await observer.stop()
        const mirrorStopped = mirror.stop()
        const checkStopped = liveViewRun.stop()
        running.stop()
        const rexStopped = rex.stop()
        await Promise.race([
          Promise.allSettled([
            mirrorStopped,
            checkStopped,
            commandChannel.settle(),
            delegateStarter.stop(),
            rexStopped,
            machine.settle(),
            heavy.stop(),
            offlineSync,
            quotaRefresh,
          ]),
          new Promise<void>((resolve) => setTimeout(resolve, 2000)),
        ])
        await new Promise<void>((resolve) => {
          let settled = false
          const done = () => {
            if (settled) return
            settled = true
            resolve()
          }
          server.close(done)
          const timer = setTimeout(() => {
            ;(
              server as { closeAllConnections?: () => void }
            ).closeAllConnections?.()
            done()
          }, 50)
          timer.unref?.()
        })
      } finally {
        await releaseDaemon(paths, owner).catch(() => undefined)
        finish()
      }
    })())
  const server = await startServer(paths.socket, {
    'heavy.enqueue': async (params) => {
      const validFingerprint =
        params.fingerprint === undefined ||
        (typeof params.fingerprint === 'string' &&
          params.fingerprint.length > 0 &&
          params.fingerprint.length <= 256)
      const validVerify =
        params.verify === undefined ||
        (typeof params.verify === 'object' &&
          params.verify !== null &&
          typeof params.verify.name === 'string' &&
          params.verify.name.length > 0 &&
          params.verify.name.length <= 200 &&
          (params.verify.kind === undefined ||
            (typeof params.verify.kind === 'string' &&
              params.verify.kind.length <= 100)) &&
          (params.verify.level === undefined ||
            (typeof params.verify.level === 'string' &&
              params.verify.level.length <= 100)) &&
          (params.verify.cwd === undefined ||
            (typeof params.verify.cwd === 'string' &&
              params.verify.cwd.length <= 500)))
      if (
        !['check', 'test', 'build', 'install', 'deploy', 'migrate'].includes(
          params.jobClass
        ) ||
        typeof params.key !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/.test(params.key) ||
        !Number.isSafeInteger(params.ownerPid) ||
        params.ownerPid <= 0 ||
        typeof params.ownerStartTime !== 'string' ||
        !params.ownerStartTime ||
        (params.provenance !== undefined &&
          params.provenance !== 'queued' &&
          params.provenance !== 'guarded') ||
        (params.command !== undefined &&
          (typeof params.command !== 'string' ||
            params.command.length > 2000)) ||
        !validFingerprint ||
        !validVerify ||
        (params.repository !== undefined &&
          (typeof params.repository !== 'string' ||
            params.repository.length > 200)) ||
        (params.memoryMb !== undefined &&
          (!Number.isFinite(params.memoryMb) ||
            params.memoryMb <= 0 ||
            params.memoryMb > 1_048_576))
      )
        throw new RequestError('bad-request', 'Invalid heavy job request.')
      // Priority and attribution come from the Execution, never client claims.
      const session = params.executionId
        ? await api()?.session(params.executionId)
        : null
      const role = session?.identity.role ?? undefined
      const who = resolveHeavyWho(params.executionId, role, session?.runId)
      return heavy.enqueue({
        ...params,
        role,
        who,
      })
    },
    'heavy.status': async (params) => {
      await heavy.tick()
      return heavy.status(params.id)
    },
    'heavy.started': async (params) => ({
      accepted: await heavy.started(
        params.id,
        params.pid,
        params.startTime,
        params.verificationId
      ),
    }),
    'heavy.finish': async (params) => {
      await heavy.finish(
        params.id,
        Boolean(params.expired),
        params.verifyResult
      )
      return { released: true }
    },
    'heavy.fleet': async () => {
      const http = await resolveLockHttp(options.homeDir, options.env)
      const read = await http?.get<FleetStatus>(
        '/delivery/fleet',
        AbortSignal.timeout(5_000)
      )
      return { fleet: read?.data ?? null, machineId: id }
    },
    'heavy.check': async (params) => {
      if (
        params.jobClass !== undefined &&
        !['check', 'test', 'build', 'install', 'deploy', 'migrate'].includes(
          params.jobClass
        )
      )
        throw new RequestError('bad-request', 'Invalid heavy class.')
      return heavy.check(params)
    },
    ping: async () => ({
      version: options.version,
      commit: options.commit ?? 'unknown',
      protocol: DAEMON_PROTOCOL,
      pid: process.pid,
      startedAt,
    }),
    status: async () => ({
      processes: running.processes(),
      installing: installingPackages(),
      outboxDepth: outbox.depth,
      lastApiError,
      machineHeartbeat: machine.heartbeatStatus,
      mirror: mirror.status(),
      memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      headroom: await running.headroom(),
    }),
    'watch.register': async (params) => {
      if (params.rexBlock) {
        // A session inside the block's session is not the block's own.
        if (params.executionId && !params.parentExecutionId)
          void rex
            .register(params.rexBlock, params.executionId, {
              ...(params.nativeRef ? { nativeRef: params.nativeRef } : {}),
              ...(params.configDir ? { configDir: params.configDir } : {}),
            })
            .catch((error) => log(String(error)))
      } else await running.register(params)
      return { watching: true }
    },
    launch: (params) => {
      if (!params.executionId || !params.command?.length || !params.cwd)
        throw new RequestError(
          'bad-request',
          'launch needs executionId, command and cwd.'
        )
      return running.launch(params)
    },
    'admission.preview': (params) => running.previewAdmission(params),
    'delegation.start': async (params) => {
      await machine.tick()
      if (machine.isDraining)
        throw new RequestError(
          'machine-draining',
          'Machine is draining; new managed launches are refused.'
        )
      if (!params.executionId)
        throw new RequestError(
          'bad-request',
          'delegation.start needs executionId.'
        )
      const api = await delegationApi()
      if (!api)
        throw new RequestError('no-credentials', 'No Projects credentials.')
      return beginDelegation({
        ...delegationContext(api),
        executionId: params.executionId,
        cwd: params.cwd,
        install: params.install,
        worktree: params.worktree,
        worktreeSetup: params.worktreeSetup,
        maxRuntimeMs: params.maxRuntimeMs,
        reportPath: params.reportPath,
        grants: params.grants,
        capabilities: params.capabilities,
      })
    },
    cancel: async (params) => ({
      cancelled:
        (await delegateStarter.cancel(params.executionId)) ||
        (await running.cancel(params.executionId, params.reason)) ||
        (await rex.cancel(params.executionId, params.reason)) ||
        (await cancelT3Delegation(params.executionId, {
          homeDir: options.homeDir,
          log: (message) => void log(message),
        })),
    }),
    children: async (params) => ({
      children: await running.childrenOf(params),
    }),
    'admission.wait': async (params, context) =>
      running.waitAdmitted(
        params.executionId,
        clampWait(params.timeoutMs),
        context?.signal
      ),
    'events.next': async (params, context) => ({
      event: await running.nextEvent(
        {
          ...params,
          timeoutMs: clampWait(params.timeoutMs),
        },
        context?.signal
      ),
    }),
    'paths.check': async (params) => {
      if (
        typeof params.cwd !== 'string' ||
        !Array.isArray(params.paths) ||
        params.paths.length > 50
      )
        throw new RequestError(
          'bad-request',
          'paths.check needs cwd and paths.'
        )
      return pathIndex.check(params)
    },
    'claims.wait': async (params, context) => {
      if (typeof params.issue !== 'string' || !params.issue)
        throw new RequestError('bad-request', 'claims.wait needs issue.')
      return pathIndex.waitForRelease(
        params.issue,
        clampWait(params.timeoutMs),
        context?.signal
      )
    },
    'notices.unseen': async (params) => {
      if (!params.executionId)
        throw new RequestError(
          'bad-request',
          'notices.unseen needs executionId.'
        )
      return noticesCache.unseen(params.executionId)
    },
    'notices.seen': async (params) => {
      if (!params.executionId || !Array.isArray(params.ids))
        throw new RequestError(
          'bad-request',
          'notices.seen needs executionId and ids.'
        )
      return noticesCache.seen(params.executionId, params.ids)
    },
    sweep: async () => {
      await running.sweepNow()
      return { swept: true as const }
    },
    'fleet.cleanup': (params) =>
      cleanup.pass(params.runId ? 'run' : 'manual', params.runId ?? null),
    'fleet.stop': (params) => {
      if (
        !Number.isSafeInteger(params.pid) ||
        params.pid <= 0 ||
        typeof params.startTime !== 'string' ||
        !params.startTime
      )
        throw new RequestError(
          'bad-request',
          'fleet.stop needs pid and startTime.'
        )
      return cleanup.stopProcess(
        params.pid,
        params.startTime,
        params.requestedBy ?? null
      )
    },
    shutdown: async () => {
      setImmediate(() => void stop())
      return { stopping: true }
    },
  })
  void machine
    .tick()
    .catch((error) =>
      log(error instanceof Error ? error.message : 'Machine enrollment failed.')
    )
  await running.start()
  void rex
    .start()
    .catch((error) => log('Rex forwarder stopped: ' + String(error)))
  void commandChannel
    .dropEndedCommands()
    .catch((error) =>
      log(
        `command channel startup drop failed: ${error instanceof Error ? error.message : String(error)}`
      )
    )
  const scheduleQuota = () => {
    if (quotaStop.signal.aborted) return
    refreshQuota()
    void quotaRefresh?.then(() => {
      if (quotaStop.signal.aborted) return
      tickKeepAlive()
      quotaTimer = setTimeout(
        scheduleQuota,
        usageWakeDelay(quotaNextReadAt, Math.floor(Date.now() / 1000))
      )
      quotaTimer.unref()
    })
  }
  scheduleQuota()
  const signInTimer = setInterval(() => {
    void wakeChangedSignIns(quotaReaders).then((woken) => {
      if (woken && !quotaStop.signal.aborted) refreshQuota()
    })
  }, SIGN_IN_CHECK_MS)
  signInTimer.unref()
  stopSignInChecks = () => clearInterval(signInTimer)
  const offlineTimer = setInterval(tickOffline, 30_000)
  offlineTimer.unref()
  stopOfflineSync = () => clearInterval(offlineTimer)
  tickOffline()
  mirror.start()
  liveViewRun.start()
  heavy.start()
  cleanup.start()
  stopSessionUpdates = startSessionUpdateFlush(
    options.homeDir,
    (message) => void log(message)
  )
  const toolsRepo = localToolsRepo(options.homeDir, options.env)
  const launcher = eight76Launcher(options.homeDir, options.env)
  stopLocalTools = startLocalToolsRefresh(
    createLocalToolsRefresher({
      repo: toolsRepo,
      source: localToolsSource(options.homeDir, options.env),
      pin: localToolsPin(options.env),
      launcher,
      projectRef: (options.env ?? process.env).EIGHT76_LOCAL_TOOLS_PROJECT,
      daemonDir: paths.dir,
      run: execCommandRunner,
      withLock: heavyQueueLock(heavy),
      log: (message) => void log(message),
    }),
    (message) => void log(message),
    () =>
      maybeRestart({
        runningCommit: options.commit ?? 'unknown',
        installedCommit: async () =>
          (await ownsLock())
            ? ((await readInstalledTools(toolsRepo)).installed?.commit ?? null)
            : null,
        isIdle: () =>
          startingDelegations === 0 &&
          delegateStarter.waiting === 0 &&
          !running.hasActiveStarts() &&
          !heavy.hasActiveJobs(),
        attempted: async () =>
          (await readRefreshRecord(paths.dir)).restartAttemptedSha,
        recordAttempt: (commit) => recordRestartAttempt(paths.dir, commit),
        spawnRestart: createRestartSpawner({
          launcher,
          logFile: paths.log,
          env: options.env ?? process.env,
          log: (message) => void log(message),
        }),
        log: (message) => void log(message),
      })
  )
  await log(`daemon ${options.version} started, pid ${process.pid}`)
  return { stopped, stop }
}
