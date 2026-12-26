import {
  compareLiveAgents,
  compareLiveOrchestrators,
  type LiveAgentRecord,
  type LiveDeleted,
  type LiveOrchestrator,
} from '@876/projects/contracts'

/** The list after one answer of `changes`. Pure; returns the same object when nothing changed. */
export function applyLiveChanges<T extends LiveOrchestrator | LiveAgentRecord>(
  current: readonly T[],
  changes: readonly (LiveOrchestrator | LiveAgentRecord | LiveDeleted)[],
  object: T['object']
): readonly T[] {
  const records = new Map(current.map((record) => [record.id, record]))
  let changed = false
  for (const change of changes) {
    if (change.object !== object) continue
    if ('deleted' in change) {
      if (records.delete(change.id)) changed = true
      continue
    }
    // `changes` overlaps the cursor, so a record can arrive again as it was.
    if (JSON.stringify(records.get(change.id)) === JSON.stringify(change))
      continue
    // The record replaces the held one whole: its expanded lists may be old.
    records.set(change.id, change as T)
    changed = true
  }
  if (!changed) return current
  return [...records.values()].sort(
    object === 'live.agent' ? compareLiveAgents : compareLiveOrchestrators
  )
}
