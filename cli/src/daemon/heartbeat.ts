import type { Outbox } from './outbox.js'
import type { Entry } from './state.js'

export const HEARTBEAT_MS = 60_000

/** Every tenth heartbeat also triggers a usage capture, which runs beside the loop. */
const USAGE_EVERY_TICKS = 10

/**
 * The machine heartbeat (every tick) shows the daemon is alive. Each running
 * execution only refreshes its own binding every fifth tick: the server treats
 * a binding as live for 15 minutes, so five minutes keeps a three-fold margin.
 */
export const SESSION_HEARTBEAT_EVERY_TICKS = 5

/** Queues the machine heartbeat and, on every fifth tick, one per live execution. */
export async function queueHeartbeats(
  entries: Iterable<Entry>,
  outbox: Outbox,
  onUsageTick: (entry: Entry) => void,
  tick: number,
  machineHeartbeat?: () => Promise<void>
): Promise<void> {
  const isUsageTick = tick % USAGE_EVERY_TICKS === 0
  const isSessionTick = tick % SESSION_HEARTBEAT_EVERY_TICKS === 0
  for (const entry of entries)
    if (entry.phase === 'running' && entry.executionId) {
      if (isSessionTick)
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
