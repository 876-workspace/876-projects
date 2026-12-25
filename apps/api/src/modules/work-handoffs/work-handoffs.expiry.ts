import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { listExpiredHandoffs } from './work-handoffs.agent-repository.js'
import { lockHandoff, withTransaction } from './work-handoffs.repository.js'
import { closeLockedHandoff } from './work-handoffs.service.js'
import { settleHandoffs } from './work-handoffs.settlement.js'

/** A day in which an orchestrator can still replace the key. */
const EXPIRY_GRACE_SECONDS = 86_400n
const BATCH = 100

/**
 * First settles every open handoff, so that shipped work closes as finished.
 * Then closes the handoffs whose key expired more than a day ago, which ends
 * their open sessions. One that fails is logged and tried again in the next run.
 */
export async function closeExpiredHandoffs(): Promise<{
  closed: number
  failed: number
}> {
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const cutoff = timestamp - EXPIRY_GRACE_SECONDS
  let closed = 0
  let failed = 0
  await settleHandoffs()
  for (const { id, tenantId } of await listExpiredHandoffs(cutoff, BATCH)) {
    try {
      const done = await withTransaction(async (tx) => {
        const row = await lockHandoff(tx, tenantId, id)
        // The key may have been replaced, or the handoff closed, just now.
        if (row?.status !== 'open' || !row.keyExpiresAt) return false
        if (row.keyExpiresAt > cutoff) return false
        await closeLockedHandoff(tx, row, 'expired', timestamp)
        return true
      })
      if (done) closed += 1
    } catch (error) {
      failed += 1
      getLogger('work-handoffs').error(
        { handoffId: id, err: error },
        'handoff_expiry_failed'
      )
    }
  }
  return { closed, failed }
}
