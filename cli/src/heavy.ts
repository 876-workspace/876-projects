import { spawn } from 'node:child_process'
import { basename } from 'node:path'
import { constants, hostname } from 'node:os'
import {
  createDaemonClient,
  DAEMON_ENDPOINTS,
  daemonPaths,
  DEFAULT_SCRIPT_JOB_CLASS,
  isTerminalDaemonCommandStatus,
  MAX_REMOTE_HEAVY_MAX_WAIT_MS,
  submitHeavyJobSchema,
  type DaemonClient,
  type DaemonHttpApi,
  type HeavyCheckResult,
  type HeavyClass,
  type HeavyHolder,
  type HeavyJobDaemonCommand,
  type RemoteHeavyJobClass,
  type RemoteHeavyScript,
} from '@876/projects/agent-daemon'
import type { FleetStatus } from '@876/projects'
import { processStartTime, resolveAncestorEntry } from '@876/projects/agent-lineage'
import type { HostEnvironment } from './env.js'
import type { CliOutput } from './cli.js'
import { machineConfig, machineId } from './daemon/machine.js'
import { managedCommand, terminateGroup, settleManagedGroup } from './daemon/processes.js'
import { isHolderAlive, readLocalHeavyCheck } from './daemon/proc-scan.js'
import { OperationLease, resolveLockHttp } from './daemon/operation-lock.js'
import {
  HEAVY_KEY_PATTERN,
  inspectLocalRepoCommit,
  parseRemoteHeavyCommand,
} from './daemon/remote-job.js'
import { formatElapsedAge, formatHostBusyBlock } from './guard/busy.js'
import { commandHeavyStats } from './heavy-stats.js'

const CLASSES: HeavyClass[] = ['check', 'test', 'build', 'install', 'deploy', 'migrate']
const REMOTE_CLASSES: RemoteHeavyJobClass[] = ['check', 'test', 'build']
const MACHINE_TARGET_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:@/-]{0,159}$/
const COMMIT_ARG_PATTERN = /^[0-9a-f]{7,64}$/i
const WAIT_UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3600_000 }
const HOLDER_POLL_MS = 100
const REMOTE_POLL_MS = 1_000
const REMOTE_POLL_GRACE_MS = 35 * 60_000
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type ParsedHeavyArgs =
  | {
      mode: 'run'
      jobClass: HeavyClass
      key: string
      maxWaitMs: number
      lock?: string
      command: string[]
    }
  | {
      mode: 'remote'
      machine: string
      commit?: string
      jobClass: RemoteHeavyJobClass
      script: RemoteHeavyScript
      workspaceFilter?: string
      targets: string[]
      key: string
      maxWaitMs: number
    }
  | {
      mode: 'check'
      json: boolean
      jobClass?: HeavyClass
      key?: string
    }
  | {
      mode: 'stats'
      args: string[]
    }

function parseCheckArgs(args: string[]): Extract<ParsedHeavyArgs, { mode: 'check' }> {
  if (args.includes('--')) throw new Error('heavy --check does not accept a command')
  let json = false
  let jobClass: HeavyClass | undefined
  let key: string | undefined
  let seenCheck = false
  for (let index = 0; index < args.length; index++) {
    const flag = args[index]!
    if (flag === '--check') {
      if (seenCheck) throw new Error('Duplicate --check option')
      seenCheck = true
      continue
    }
    if (flag === '--json') {
      json = true
      continue
    }
    if (flag === '--class' || flag === '--key') {
      const value = args[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`Invalid heavy option: ${flag}`)
      if (flag === '--class') {
        if (jobClass !== undefined) throw new Error('Duplicate --class option')
        if (!CLASSES.includes(value as HeavyClass))
          throw new Error('heavy --class must be check, test, build, install, deploy or migrate')
        jobClass = value as HeavyClass
      } else {
        if (key !== undefined) throw new Error('Duplicate --key option')
        if (!HEAVY_KEY_PATTERN.test(value)) throw new Error('Invalid heavy key')
        key = value
      }
      index += 1
      continue
    }
    throw new Error(`Invalid heavy option: ${flag}`)
  }
  return { mode: 'check', json, ...(jobClass ? { jobClass } : {}), ...(key ? { key } : {}) }
}

export function parseHeavyArgs(args: string[]): ParsedHeavyArgs {
  if (args[0] === 'stats') return { mode: 'stats', args: args.slice(1) }
  if (args.includes('--check')) return parseCheckArgs(args)
  const separator = args.indexOf('--')
  if (separator < 0 || separator === args.length - 1) throw new Error('heavy requires -- command…')
  const values = new Map<string, string>()
  for (let index = 0; index < separator; index += 2) {
    const flag = args[index]!
    const value = args[index + 1]
    if (!['--class', '--key', '--max-wait', '--lock', '--on', '--commit'].includes(flag) || !value || value.startsWith('--') || values.has(flag))
      throw new Error(`Invalid heavy option: ${flag}`)
    values.set(flag, value)
  }
  const duration = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(values.get('--max-wait') ?? '20m')
  const maxWaitMs = duration ? Number(duration[1]) * (WAIT_UNITS[duration[2]!] ?? 0) : 0
  const command = args.slice(separator + 1)
  const targetMachine = values.get('--on')
  const commit = values.get('--commit')

  if (targetMachine !== undefined) {
    if (!MACHINE_TARGET_PATTERN.test(targetMachine) || targetMachine.includes('..')) {
      throw new Error('Invalid --on machine target')
    }
    if (values.has('--lock')) {
      throw new Error('heavy --on cannot be combined with --lock')
    }
    const requestedClass = values.get('--class') as HeavyClass | undefined
    if (requestedClass !== undefined && !REMOTE_CLASSES.includes(requestedClass as RemoteHeavyJobClass)) {
      throw new Error('heavy --on only supports check, test, or build classes')
    }
    if (commit !== undefined && !COMMIT_ARG_PATTERN.test(commit)) {
      throw new Error('Invalid --commit SHA: expected 7-64 hex characters')
    }
    if (!Number.isFinite(maxWaitMs) || maxWaitMs < 1_000 || maxWaitMs > MAX_REMOTE_HEAVY_MAX_WAIT_MS) {
      throw new Error('Invalid --max-wait for remote job (between 1s and 1h)')
    }
    const spec = parseRemoteHeavyCommand(command)
    const jobClass = (requestedClass as RemoteHeavyJobClass | undefined) ?? DEFAULT_SCRIPT_JOB_CLASS[spec.script]
    const key = values.get('--key') ?? `${basename(process.cwd())}:${jobClass}`
    if (!HEAVY_KEY_PATTERN.test(key) || key.includes('..')) throw new Error('Invalid heavy key')
    return {
      mode: 'remote',
      machine: targetMachine,
      ...(commit ? { commit } : {}),
      jobClass,
      script: spec.script,
      ...(spec.workspaceFilter ? { workspaceFilter: spec.workspaceFilter } : {}),
      targets: spec.targets,
      key,
      maxWaitMs: Math.trunc(maxWaitMs),
    }
  }

  if (commit !== undefined) throw new Error('heavy --commit requires --on <machine>')
  const jobClass = values.get('--class') as HeavyClass
  if (!CLASSES.includes(jobClass)) throw new Error('heavy --class must be check, test, build, install, deploy or migrate')
  if (!Number.isFinite(maxWaitMs) || maxWaitMs <= 0 || maxWaitMs > 86400000) throw new Error('Invalid --max-wait (maximum 24h)')
  const key = values.get('--key') ?? `${basename(process.cwd())}:${jobClass}`
  if (!HEAVY_KEY_PATTERN.test(key)) throw new Error('Invalid heavy key')
  const lock = values.get('--lock')
  if (lock !== undefined && (!lock.trim() || lock.length > 200)) throw new Error('Invalid lock scope')
  if ((jobClass === 'deploy' || jobClass === 'migrate') && !lock) throw new Error('deploy and migrate require --lock <scope>')
  return { mode: 'run', jobClass, key, maxWaitMs, lock, command }
}

/** Execute with inherited terminal streams, argument boundaries and exit status. */
export async function runHeavyCommand(command: string[], options: {
  lease?: OperationLease; verify?: () => Promise<boolean>; out: CliOutput
}) {
  const [file, ...args] = managedCommand(command)
  const child = spawn(file!, args, { stdio: 'inherit', detached: process.platform !== 'win32',
    env: { ...process.env, EIGHT76_HEAVY_ACTIVE: '1',
      ...(options.lease ? { PROJECTS_OPERATION_FENCING_TOKEN: options.lease.fencingToken } : {}) } })
  let lost = false
  let checking = false
  let finished = false
  let interrupted: number | undefined
  let cancelTermination: (() => void) | undefined
  const stop = () => { if (child.pid && !cancelTermination) cancelTermination = terminateGroup(child.pid) }
  const onLost = () => { if (lost || finished) return; lost = true; options.out.log('Operation lease or daemon connection lost; stopping command.'); stop() }
  const interrupt = () => { interrupted = 130; stop() }
  const terminate = () => { interrupted = 143; stop() }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', terminate)
  options.lease?.start(onLost)
  const timer = options.verify ? setInterval(() => {
    if (checking) return
    checking = true
    void options.verify!().then((ok) => { if (!ok) onLost() }, onLost).finally(() => { checking = false })
  }, 1000) : undefined
  let exitCode = 1
  try {
    exitCode = await new Promise<number>((resolve) => {
      child.once('error', (error) => { options.out.log(`Could not start heavy command: ${error.message}`); resolve(127) })
      child.once('exit', (code, signal) => {
        const signalNumber = signal ? constants.signals[signal] : undefined
        resolve(code ?? (signalNumber ? 128 + signalNumber : 1))
      })
    })
  } finally {
    clearInterval(timer)
    cancelTermination?.()
    if (child.pid) await settleManagedGroup(child.pid)
    finished = true
    process.off('SIGINT', interrupt)
    process.off('SIGTERM', terminate)
  }
  return lost ? 75 : interrupted ?? exitCode
}

export function formatHeavyCheck(result: HeavyCheckResult, now = Date.now()): string {
  const activeCount = result.admitted.length + result.observed.length
  const headroomMb = Math.max(0, Math.floor(result.memAvailableMb - result.reserveMb))
  const lines = [
    result.busy
      ? `busy (${result.machine}): ${result.busyReason ?? 'host capacity limit'}`
      : `free (${result.machine}): ${Math.max(0, result.concurrencyCap - activeCount)} slot(s) available`,
    `capacity: ${activeCount}/${result.concurrencyCap} heavy, ${headroomMb} MB headroom (${Math.round(result.memAvailableMb)} MB available, ${result.reserveMb} MB reserve), PSI ${result.memoryPressure}%`,
  ]
  for (const holder of result.holders) {
    const gb = (Math.max(0, holder.rssMb) / 1024).toFixed(1)
    const age = formatElapsedAge(Math.max(0, now - holder.startedAt))
    const pidPart = holder.pid > 0 ? `pid ${holder.pid}` : 'pid unknown'
    lines.push(
      `holder: ${holder.key} (${holder.provenance}, ${pidPart}, ${gb} GB, ${age}, ${holder.who})`
    )
  }
  for (const waiter of result.queued) {
    const age = formatElapsedAge(waiter.waitedMs)
    lines.push(
      `queued #${waiter.position}: ${waiter.key} (${waiter.jobClass}, ${age}, ${waiter.who}${waiter.behindKey ? `, behind ${waiter.behindKey}` : ''})`
    )
  }
  if (result.retryAfterSec !== undefined) {
    lines.push(`retry-after: ${result.retryAfterSec}s`)
  }
  return lines.join('\n')
}

export type HeavyDependencies = {
  client?: DaemonClient
  run?: typeof runHeavyCommand
  stderr?: (line: string) => void
  localCheck?: typeof readLocalHeavyCheck
  stats?: typeof commandHeavyStats
  holderAlive?: (pid: number, startTime: string) => Promise<boolean>
  http?: DaemonHttpApi
  cwd?: string
  inspectRepo?: typeof inspectLocalRepoCommit
  pollIntervalMs?: number
}

async function commandHeavyCheck(
  env: HostEnvironment,
  out: CliOutput,
  parsed: Extract<ParsedHeavyArgs, { mode: 'check' }>,
  dependencies: HeavyDependencies
): Promise<number> {
  const client =
    dependencies.client ??
    createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
  let result: HeavyCheckResult
  try {
    if (process.env.PROJECTS_DAEMON === 'off' && !dependencies.client) {
      throw new Error('disabled')
    }
    await client.call('ping', {})
    result = await client.call('heavy.check', {
      ...(parsed.jobClass ? { jobClass: parsed.jobClass } : {}),
      ...(parsed.key ? { key: parsed.key } : {}),
    })
  } catch {
    const localCheck = dependencies.localCheck ?? readLocalHeavyCheck
    result = await localCheck({
      homeDir: env.homeDir,
      ...(parsed.jobClass ? { jobClass: parsed.jobClass } : {}),
      ...(parsed.key ? { key: parsed.key } : {}),
    })
  }
  out.log(parsed.json ? JSON.stringify(result, null, 2) : formatHeavyCheck(result))
  return result.busy ? 75 : 0
}

async function waitForHeavyStep(
  stepMs: number,
  holder: HeavyHolder | undefined,
  holderAlive: (pid: number, startTime: string) => Promise<boolean>
) {
  if (!holder || holder.pid <= 0 || !holder.startTime || process.platform !== 'linux') {
    await sleep(stepMs)
    return
  }
  let remaining = stepMs
  while (remaining > 0) {
    const slice = Math.min(HOLDER_POLL_MS, remaining)
    await sleep(slice)
    remaining -= slice
    if (!(await holderAlive(holder.pid, holder.startTime).catch(() => true))) {
      return
    }
  }
}

async function resolveTargetMachine(
  http: DaemonHttpApi,
  target: string,
  out: CliOutput
): Promise<{ ok: true; machineId: string } | { ok: false; code: number }> {
  const fleet = await http.get<FleetStatus>(
    `/delivery/fleet?machine=${encodeURIComponent(target)}`,
    AbortSignal.timeout(15_000)
  )
  if (fleet.error || !fleet.data) {
    out.log(fleet.error?.message ?? 'Unable to query fleet machines.')
    return { ok: false, code: fleet.error?.code === 'network/offline' ? 75 : 1 }
  }
  const exactId = fleet.data.machines.find((machine) => machine.id === target)
  const labelMatches = exactId
    ? [exactId]
    : fleet.data.machines.filter((machine) => machine.label === target)
  if (labelMatches.length === 0) {
    out.log(`Unknown target machine: ${target}`)
    return { ok: false, code: 1 }
  }
  if (labelMatches.length > 1) {
    out.log(`Ambiguous machine label "${target}". Pass an exact machine ID.`)
    return { ok: false, code: 1 }
  }
  const machine = labelMatches[0]!
  if (!machine.online) {
    out.log(`Target machine ${machine.label} (${machine.id}) is offline.`)
    return { ok: false, code: 75 }
  }
  if (machine.draining) {
    out.log(`Target machine ${machine.label} (${machine.id}) is draining.`)
    return { ok: false, code: 75 }
  }
  return { ok: true, machineId: machine.id }
}

async function commandHeavyRemote(
  env: HostEnvironment,
  out: CliOutput,
  parsed: Extract<ParsedHeavyArgs, { mode: 'remote' }>,
  dependencies: HeavyDependencies
): Promise<number> {
  let repo: Awaited<ReturnType<typeof inspectLocalRepoCommit>>
  try {
    repo = await (dependencies.inspectRepo ?? inspectLocalRepoCommit)(
      dependencies.cwd ?? process.cwd(),
      parsed.commit
    )
  } catch (error) {
    out.log(error instanceof Error ? error.message : String(error))
    return 1
  }

  const http = dependencies.http ?? (await resolveLockHttp(env.homeDir))
  if (!http) {
    out.log('Remote heavy jobs require Projects credentials.')
    return 1
  }

  const resolved = await resolveTargetMachine(http, parsed.machine, out)
  if (!resolved.ok) return resolved.code

  const executionId =
    process.env.PROJECTS_EXECUTION_ID ??
    (await resolveAncestorEntry(env.homeDir))?.executionId ??
    undefined

  let submitBody: ReturnType<typeof submitHeavyJobSchema.parse>
  try {
    submitBody = submitHeavyJobSchema.parse({
      kind: 'heavy_job',
      machine: resolved.machineId,
      repositoryUrl: repo.repositoryUrl,
      commitSha: repo.commitSha,
      script: parsed.script,
      jobClass: parsed.jobClass,
      ...(parsed.workspaceFilter ? { workspaceFilter: parsed.workspaceFilter } : {}),
      ...(parsed.targets.length > 0 ? { targets: parsed.targets } : {}),
      key: parsed.key,
      maxWaitMs: parsed.maxWaitMs,
      ...(executionId ? { requestedByExecutionId: executionId } : {}),
    })
  } catch (error) {
    out.log(error instanceof Error ? error.message : String(error))
    return 1
  }

  const submitted = await http.post<HeavyJobDaemonCommand>(
    DAEMON_ENDPOINTS.submitCommand(),
    submitBody,
    AbortSignal.timeout(15_000)
  )
  if (submitted.error || !submitted.data) {
    const code = submitted.error?.code ?? ''
    out.log(submitted.error?.message ?? 'Failed to submit remote heavy job.')
    return /busy|offline|draining/i.test(code) ? 75 : 1
  }

  let current = submitted.data
  out.log(
    `Submitted ${parsed.key} to ${current.machineLabel ?? current.machineId} (${current.id}) at ${repo.commitSha.slice(0, 12)}`
  )

  const pollIntervalMs = Math.max(10, dependencies.pollIntervalMs ?? REMOTE_POLL_MS)
  const deadline = Date.now() + parsed.maxWaitMs + REMOTE_POLL_GRACE_MS
  let lastStatus = current.status
  let pollErrors = 0
  let interrupted: number | undefined
  const onSigInt = () => { interrupted = 130 }
  const onSigTerm = () => { interrupted = 143 }
  process.on('SIGINT', onSigInt)
  process.on('SIGTERM', onSigTerm)

  try {
    while (!isTerminalDaemonCommandStatus(current.status)) {
      if (interrupted !== undefined) {
        out.log(`Stopped waiting for remote job ${current.id}.`)
        return interrupted
      }
      if (Date.now() >= deadline) {
        out.log(`Timed out waiting for remote job ${current.id}.`)
        return 75
      }
      await sleep(Math.min(pollIntervalMs, Math.max(1, deadline - Date.now())))
      if (interrupted !== undefined) {
        out.log(`Stopped waiting for remote job ${current.id}.`)
        return interrupted
      }
      const next = await http.get<HeavyJobDaemonCommand>(
        DAEMON_ENDPOINTS.command(current.id),
        AbortSignal.timeout(15_000)
      )
      if (next.error || !next.data) {
        pollErrors += 1
        const code = next.error?.code ?? ''
        const transient = /network\/|timeout|unavailable|rate/i.test(code)
        if (!transient || pollErrors >= 3) {
          out.log(next.error?.message ?? `Lost status for remote job ${current.id}.`)
          return transient ? 75 : 1
        }
        continue
      }
      pollErrors = 0
      current = next.data
      if (current.status !== lastStatus && !isTerminalDaemonCommandStatus(current.status)) {
        lastStatus = current.status
        out.log(`Remote job ${current.id}: ${current.status}`)
      }
    }
  } finally {
    process.off('SIGINT', onSigInt)
    process.off('SIGTERM', onSigTerm)
  }

  const tail = current.result?.outputTail?.trimEnd()
  if (tail) out.log(tail)

  if (current.status === 'busy' || current.result?.busy) {
    out.log(
      current.result?.error ??
        `Target machine ${current.machineLabel ?? current.machineId} is busy.`
    )
    return current.result?.exitCode ?? 75
  }
  if (current.status === 'expired') {
    out.log(
      current.result?.error ??
        `Remote job ${current.id} expired waiting for target machine.`
    )
    return 75
  }
  if (current.status === 'succeeded') {
    out.log(`Remote job ${current.id} succeeded (exit 0)`)
    return current.result?.exitCode ?? 0
  }
  if (current.result?.error) out.log(current.result.error)
  if (current.status === 'cancelled') {
    out.log(`Remote job ${current.id} cancelled`)
    return current.result?.exitCode ?? 130
  }
  const code = current.result?.exitCode ?? 1
  out.log(`Remote job ${current.id} failed (exit ${code})`)
  return code
}

export async function commandHeavy(env: HostEnvironment, out: CliOutput, args: string[], dependencies: HeavyDependencies = {}): Promise<number> {
  let parsed: ParsedHeavyArgs
  try { parsed = parseHeavyArgs(args) }
  catch (error) { out.log((error as Error).message); return 1 }
  if (parsed.mode === 'stats') {
    return (dependencies.stats ?? commandHeavyStats)(env, out, parsed.args)
  }
  if (parsed.mode === 'check') {
    return commandHeavyCheck(env, out, parsed, dependencies)
  }
  if (parsed.mode === 'remote') {
    return commandHeavyRemote(env, out, parsed, dependencies)
  }
  const run = dependencies.run ?? runHeavyCommand
  const stderr = dependencies.stderr ?? console.error
  const holderAlive = dependencies.holderAlive ?? ((pid, startTime) => isHolderAlive(pid, startTime))
  const client = dependencies.client ?? createDaemonClient(daemonPaths(env.homeDir, process.env).socket)
  const exclusive = !!parsed.lock
  try {
    if (process.env.PROJECTS_DAEMON === 'off' && !dependencies.client) throw new Error('disabled')
    await client.call('ping', {})
  } catch {
    if (exclusive) { out.log('Daemon unavailable; exclusive work requires the daemon and an operation lock.'); return 75 }
    out.log('Warning: daemon unavailable; running heavy command directly.')
    return run(parsed.command, { out })
  }
  const ownerStartTime = await processStartTime(process.pid)
  if (!ownerStartTime) { out.log('Cannot identify the heavy client process.'); return 75 }
  const executionId = process.env.PROJECTS_EXECUTION_ID ?? (await resolveAncestorEntry(env.homeDir))?.executionId ?? undefined
  let id: string | undefined
  let admitted = false
  let lease: OperationLease | undefined
  const waitStartedAt = Date.now()
  try {
    let status = await client.call('heavy.enqueue', { jobClass: parsed.jobClass, key: parsed.key,
      maxWaitMs: parsed.maxWaitMs, ownerPid: process.pid, ownerStartTime,
      executionId, provenance: 'queued', command: parsed.command.join(' ') }, 15_000)
    id = status.id
    if (status.state === 'queued') out.log(`Queued ${parsed.key}: ${status.reason}`)
    const deadline = waitStartedAt + parsed.maxWaitMs
    while (status.state === 'queued' && Date.now() < deadline) {
      await waitForHeavyStep(Math.min(1000, Math.max(1, deadline - Date.now())), status.holder, holderAlive)
      status = await client.call('heavy.status', { id })
    }
    if (status.state !== 'admitted') {
      const machine =
        status.machine ??
        (await machineConfig(env.homeDir)
          .then((cfg) => cfg.label)
          .catch(() => hostname()))
      const holder = status.holder
        ? {
            command: status.holder.command || status.holder.key,
            pid: status.holder.pid > 0 ? status.holder.pid : null,
            rssMb: status.holder.rssMb,
            elapsedMs: Math.max(0, Date.now() - status.holder.startedAt),
            who: status.holder.who,
          }
        : null
      stderr(
        formatHostBusyBlock({
          machine,
          jobClass: parsed.jobClass,
          key: parsed.key,
          waitedMs: Math.max(0, Date.now() - waitStartedAt),
          retryAfterSec: status.retryAfterSec,
          holder,
          reason: status.reason,
        })
      )
      return 75
    }
    admitted = true
    out.log(`Admitted ${parsed.key}`)
    if (parsed.lock) {
      if (!executionId) { out.log('An operation lock requires a current Execution.'); return 75 }
      const http = await resolveLockHttp(env.homeDir)
      if (!http) { out.log('Operation lock unavailable: no Projects credentials.'); return 75 }
      const acquired = await OperationLease.acquire(http, { scope: parsed.lock, holderExecutionId: executionId,
        machineId: await machineId(env.homeDir), ttlSeconds: 90 })
      if (acquired.error) { out.log(`Operation lock refused: ${acquired.error.code}`); return 75 }
      lease = acquired.data!
    }
    // The owner is the command wrapper; descendants inherit its OOM score.
    const started = await client.call('heavy.started', { id, pid: process.pid, startTime: ownerStartTime })
    if (!started.accepted) { out.log('host busy: admission was withdrawn'); return 75 }
    return await run(parsed.command, { out, lease, verify: async () => (await client.call('heavy.status', { id: id! })).state === 'admitted' })
  } catch (error) {
    out.log(`Heavy work stopped: ${error instanceof Error ? error.message : String(error)}`)
    return 75
  } finally {
    if (lease) {
      const released = await lease.release().then((result) => !result.error, () => false)
      if (!released) out.log('Operation lock release failed; it will expire.')
    }
    if (id) await client.call('heavy.finish', admitted ? { id } : { id, expired: true }).catch(() => undefined)
  }
}
