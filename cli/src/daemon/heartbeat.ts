import { AGENT_PROCESS_HEARTBEAT_MS } from '@876/projects'
import type { Outbox } from './outbox.js'
import type { Entry } from './state.js'

export const HEARTBEAT_MS = 60_000

/** Every tenth heartbeat also triggers a usage capture, which runs beside the loop. */
const USAGE_EVERY_TICKS = 10
export const USAGE_READ_MS = USAGE_EVERY_TICKS * HEARTBEAT_MS

/**
 * The machine heartbeat (every tick) shows the daemon is alive. Each running
 * execution only refreshes its own binding once per AGENT_PROCESS_HEARTBEAT_MS,
 * and the API reads its process as stale after two missed beats.
 */
export const SESSION_HEARTBEAT_EVERY_TICKS =
  AGENT_PROCESS_HEARTBEAT_MS / HEARTBEAT_MS

/**
 * Queues the machine heartbeat and, on every fifth tick, one per live execution
 * that the server does not hear of through the mirror.
 */
export async function queueHeartbeats(
  entries: Iterable<Entry>,
  outbox: Outbox,
  onUsageTick: (entry: Entry) => void,
  tick: number,
  machineHeartbeat?: () => Promise<void>,
  mirrored?: (executionId: string) => boolean
): Promise<void> {
  const isUsageTick = tick % USAGE_EVERY_TICKS === 0
  const isSessionTick = tick % SESSION_HEARTBEAT_EVERY_TICKS === 0
  for (const entry of entries)
    if (entry.phase === 'running' && entry.executionId) {
      if (isSessionTick && (entry.managed || !mirrored?.(entry.executionId)))
        await outbox.enqueue(
          `heartbeat:${entry.executionId}`,
          entry.executionId,
          { kind: 'runtime-update', body: { heartbeat: true } },
          true
        )
      if (isUsageTick) onUsageTick(entry)
    }
  await machineHeartbeat?.()
}
