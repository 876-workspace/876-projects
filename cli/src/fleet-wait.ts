import { readFleetContext, formatFleetContext } from './fleet-context.js'
import {
  cursorOf,
  detectFleetEvents,
  readFleetDigest,
  type FleetDigest,
  type FleetDigestCursor,
  type FleetEvent,
} from '@876/projects'
import { resolveCallingExecutionId } from './daemon/commands.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'

type Out = { log(message: string): void }

const USAGE =
  'Usage: eight76 wait --fleet [--on <claim|execution|account|machine>…] [--timeout <ms>] [--json]'
const DEFAULT_TIMEOUT_MS = 30 * 60_000
/** One server read per interval, in this process: no model turn and no tokens while it waits. */
export const FLEET_WATCH_INTERVAL_MS = 60_000

export type FleetWaitDeps = {
  read?: () => Promise<FleetDigest | null>
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  intervalMs?: number
}

const flag = (args: string[], name: string) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

/**
 * `eight76 wait --fleet`: blocks until a claim starts or is released, an
 * account's quota is exhausted, a machine goes offline, or one of the caller's
 * requests is blocked or admitted. It prints the events once and exits. Routine
 * samples (memory, percentages, ages) never wake it.
 */
export async function commandWaitFleet(
  env: HostEnvironment,
  out: Out,
  args: string[],
  deps: FleetWaitDeps = {}
): Promise<number> {
  const rawTimeout = flag(args, '--timeout')
  const timeoutMs =
    rawTimeout !== undefined ? Number(rawTimeout) : DEFAULT_TIMEOUT_MS
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    out.log(USAGE)
    return 2
  }
  const wanted = args.flatMap((arg, i) =>
    arg === '--on' && args[i + 1] ? [args[i + 1]!] : []
  )
  const read =
    deps.read ??
    (await (async () => {
      const api = await resolveDelegationApi(env.homeDir)
      if (!api) return null
      const executionId = await resolveCallingExecutionId(env.homeDir).catch(
        () => null
      )
      return () =>
        readFleetDigest(api.projects, api.organizationId, { executionId })
    })())
  if (!read) {
    out.log('No Projects credentials.')
    return 1
  }
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = deps.now ?? Date.now
  const started = now()
  const context = () => resolveDelegationApi(env.homeDir).catch(() => null).then((api) => readFleetContext(api))
  let cursor: FleetDigestCursor | null = null
  for (;;) {
    const digest = await read().catch(() => null)
    if (digest) {
      if (cursor) {
        const events = detectFleetEvents(cursor, digest).filter(
          (event: FleetEvent) =>
            wanted.length === 0 ||
            wanted.some((kind) => event.kind.startsWith(`${kind}.`))
        )
        if (events.length > 0) {
          const fleetContext = await context()
          out.log(
            args.includes('--json')
              ? JSON.stringify({ revision: digest.revision, events, fleetContext })
              : [...events.map((event) => `${event.kind}: ${event.line}`), formatFleetContext(fleetContext)].join('\n')
          )
          return 0
        }
      }
      cursor = cursorOf(digest)
    }
    const left = timeoutMs - (now() - started)
    if (left <= 0) {
      const fleetContext = await context()
      out.log(args.includes('--json') ? JSON.stringify({ timedOut: true, fleetContext }) : `No fleet events before the timeout.\n${formatFleetContext(fleetContext)}`)
      return 2
    }
    await sleep(Math.min(deps.intervalMs ?? FLEET_WATCH_INTERVAL_MS, left))
  }
}
