import { spawn } from 'node:child_process'
import { basename } from 'node:path'
import { constants, hostname } from 'node:os'
import { createDaemonClient, daemonPaths, type DaemonClient, type HeavyClass } from '@876/projects/agent-daemon'
import { processStartTime, resolveAncestorEntry } from '@876/projects/agent-lineage'
import type { HostEnvironment } from './env.js'
import type { CliOutput } from './cli.js'
import { managedCommand, terminateGroup, settleManagedGroup } from './daemon/processes.js'
import { OperationLease, resolveLockHttp } from './daemon/operation-lock.js'

const CLASSES: HeavyClass[] = ['check', 'test', 'build', 'deploy', 'migrate']
const WAIT_UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3600_000 }
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function parseHeavyArgs(args: string[]) {
  const separator = args.indexOf('--')
  if (separator < 0 || separator === args.length - 1) throw new Error('heavy requires -- command…')
  const values = new Map<string, string>()
  for (let index = 0; index < separator; index += 2) {
    const flag = args[index]!
    const value = args[index + 1]
    if (!['--class', '--key', '--max-wait', '--lock'].includes(flag) || !value || value.startsWith('--') || values.has(flag))
      throw new Error(`Invalid heavy option: ${flag}`)
    values.set(flag, value)
  }
  const jobClass = values.get('--class') as HeavyClass
  if (!CLASSES.includes(jobClass)) throw new Error('heavy --class must be check, test, build, deploy or migrate')
  const duration = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(values.get('--max-wait') ?? '20m')
  const maxWaitMs = duration ? Number(duration[1]) * (WAIT_UNITS[duration[2]!] ?? 0) : 0
  if (!Number.isFinite(maxWaitMs) || maxWaitMs <= 0 || maxWaitMs > 86400000) throw new Error('Invalid --max-wait (maximum 24h)')
  const key = values.get('--key') ?? `${basename(process.cwd())}:${jobClass}`
  if (!/^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/.test(key)) throw new Error('Invalid heavy key')
  const lock = values.get('--lock')
  if (lock !== undefined && (!lock.trim() || lock.length > 200)) throw new Error('Invalid lock scope')
  if ((jobClass === 'deploy' || jobClass === 'migrate') && !lock) throw new Error('deploy and migrate require --lock <scope>')
  return { jobClass, key, maxWaitMs, lock, command: args.slice(separator + 1) }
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

export async function commandHeavy(env: HostEnvironment, out: CliOutput, args: string[], dependencies: {
  client?: DaemonClient
  run?: typeof runHeavyCommand
} = {}): Promise<number> {
  let parsed: ReturnType<typeof parseHeavyArgs>
  try { parsed = parseHeavyArgs(args) }
  catch (error) { out.log((error as Error).message); return 1 }
  const run = dependencies.run ?? runHeavyCommand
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
  let lease: OperationLease | undefined
  try {
    let status = await client.call('heavy.enqueue', { jobClass: parsed.jobClass, key: parsed.key,
      maxWaitMs: parsed.maxWaitMs, ownerPid: process.pid, ownerStartTime,
      executionId }, 15_000)
    id = status.id
    if (status.state === 'queued') out.log(`Queued ${parsed.key}: ${status.reason}`)
    const deadline = Date.now() + parsed.maxWaitMs
    while (status.state === 'queued' && Date.now() < deadline) {
      await sleep(Math.min(1000, Math.max(1, deadline - Date.now())))
      status = await client.call('heavy.status', { id })
    }
    if (status.state !== 'admitted') { out.log(`host busy: ${status.reason ?? 'maximum wait exceeded'}`); return 75 }
    out.log(`Admitted ${parsed.key}`)
    if (parsed.lock) {
      if (!executionId) { out.log('An operation lock requires a current Execution.'); return 75 }
      const http = await resolveLockHttp(env.homeDir)
      if (!http) { out.log('Operation lock unavailable: no Projects credentials.'); return 75 }
      const acquired = await OperationLease.acquire(http, { scope: parsed.lock, holderExecutionId: executionId,
        machineId: hostname(), ttlSeconds: 90 })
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
    if (id) await client.call('heavy.finish', { id }).catch(() => undefined)
  }
}
