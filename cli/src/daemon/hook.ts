import { dirname, join } from 'node:path'

import type { ExecutionNotice } from '@876/projects/notices'

import {
  createDaemonClient,
  daemonPaths,
  ensureDaemon,
  type DaemonClient,
  type WatchRegisterParams,
} from '@876/projects/agent-daemon'

import { configDirField } from './session-artifacts.js'

/** The daemon bundle that sits next to the CLI entry. */
export const daemonEntryOf = (cliEntry: string) =>
  join(dirname(cliEntry), 'daemon.js')

export const NO_DAEMON_WARNING =
  'No eight76 daemon runs here, so nothing renews the access of this worker or stops it at its longest runtime. Run eight76 daemon start.'

/**
 * Starts the daemon that looks after a started worker when none runs, and
 * returns the warning to show when it cannot. Tests start no daemon.
 */
export async function ensureWorkerDaemon(
  homeDir: string,
  cliEntry: string,
  env: Record<string, string | undefined> = process.env
): Promise<string | null> {
  if (env.PROJECTS_DAEMON === 'off' || env.VITEST || env.NODE_ENV === 'test')
    return null
  const client = await ensureDaemon({
    homeDir,
    daemonEntry: daemonEntryOf(cliEntry),
    env,
    startTimeoutMs: 3000,
  }).catch(() => null)
  return client ? null : NO_DAEMON_WARNING
}

/** Hooks never wait longer than this for the daemon. */
export const HOOK_DAEMON_WAIT_MS = 300

const within = <T>(work: Promise<T>, fallback: T): Promise<T> =>
  Promise.race([
    work.catch(() => fallback),
    new Promise<T>((resolve) =>
      setTimeout(() => resolve(fallback), HOOK_DAEMON_WAIT_MS).unref()
    ),
  ])

/** Hooks see the harness environment plus the explicit one. */
const withProcessEnv = (env: Record<string, string | undefined>) => ({
  ...process.env,
  ...env,
})
const clientFor = (homeDir: string, env: Record<string, string | undefined>) =>
  createDaemonClient(daemonPaths(homeDir, env).socket)

/** Starts the daemon if it is not running; the hook does not wait for it. */
export async function startDaemonForHook(input: {
  homeDir: string
  env: Record<string, string | undefined>
  daemonEntry: string
}): Promise<void> {
  await within<DaemonClient | null>(
    ensureDaemon({ ...input, env: withProcessEnv(input.env) }),
    null
  )
}

export async function watchWithDaemon(
  input: { homeDir: string; env: Record<string, string | undefined> },
  params: WatchRegisterParams
): Promise<void> {
  const env = withProcessEnv(input.env)
  if (env.PROJECTS_DAEMON === 'off') return
  await within(
    clientFor(input.homeDir, env)
      .call(
        'watch.register',
        {
          ...params,
          ...configDirField(params.nativeRef, env),
          ...(env.REX_BLOCK ? { rexBlock: env.REX_BLOCK } : {}),
        },
        HOOK_DAEMON_WAIT_MS
      )
      .then(() => undefined),
    undefined
  )
}

/** True when a running daemon watches this pid. */
export async function daemonWatchesPid(
  input: { homeDir: string; env: Record<string, string | undefined> },
  pid: number
): Promise<boolean> {
  const env = withProcessEnv(input.env)
  if (env.PROJECTS_DAEMON === 'off') return false
  return within(
    clientFor(input.homeDir, env)
      .call('status', {}, HOOK_DAEMON_WAIT_MS)
      .then((status) =>
        status.processes.some(
          (process) => process.pid === pid && process.phase === 'running'
        )
      ),
    false
  )
}

/**
 * Unseen notices from the daemon's cache. Null when the daemon is off or
 * unreachable, so the caller can ask the API instead.
 */
export async function daemonUnseenNotices(
  input: { homeDir: string; env: Record<string, string | undefined> },
  executionId: string,
  timeoutMs: number
): Promise<ExecutionNotice[] | null> {
  const env = withProcessEnv(input.env)
  if (env.PROJECTS_DAEMON === 'off') return null
  try {
    const { notices } = await clientFor(input.homeDir, env).call(
      'notices.unseen',
      { executionId },
      timeoutMs
    )
    return notices
  } catch {
    return null
  }
}

/** Ids the daemon confirmed seen; null when the daemon is off or unreachable. */
export async function daemonMarkNoticesSeen(
  input: { homeDir: string; env: Record<string, string | undefined> },
  executionId: string,
  ids: string[],
  timeoutMs: number
): Promise<string[] | null> {
  const env = withProcessEnv(input.env)
  if (env.PROJECTS_DAEMON === 'off') return null
  try {
    const { seen } = await clientFor(input.homeDir, env).call(
      'notices.seen',
      { executionId, ids },
      timeoutMs
    )
    return seen
  } catch {
    return null
  }
}
