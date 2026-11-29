import type { Outbox } from './outbox.js'
import type { Entry } from './state.js'

export const HEARTBEAT_MS = 60_000

/** Every tenth heartbeat also triggers a usage capture, which runs beside the loop. */
const USAGE_EVERY_TICKS = 10

/** Queues one heartbeat per live process that has an execution. */
export async function queueHeartbeats(
  entries: Iterable<Entry>,
  outbox: Outbox,
  onUsageTick: (entry: Entry) => void,
  tick: number,
  machineHeartbeat?: () => Promise<void>
): Promise<void> {
  const isUsageTick = tick % USAGE_EVERY_TICKS === 0
  for (const entry of entries)
    if (entry.phase === 'running' && entry.executionId) {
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
