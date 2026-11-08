import type { Outbox } from './outbox.js'
import type { Entry } from './state.js'

export const HEARTBEAT_MS = 60_000

/** Queues one heartbeat per live process that has an execution. */
export async function queueHeartbeats(
  entries: Iterable<Entry>,
  outbox: Outbox
): Promise<void> {
  for (const entry of entries)
    if (entry.phase === 'running' && entry.executionId)
      await outbox.enqueue(
        `heartbeat:${entry.executionId}`,
        entry.executionId,
        { kind: 'runtime-update', body: { heartbeat: true } },
        true
      )
}
