import { getLogger } from '../../platform/logger.js'
import { resolveModuleEntitlements } from '../../platform/module-entitlements.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { effectiveModules } from '../module-state/index.js'
import { transaction } from './issues.repository.js'
import { applyIssueArchive } from './issues.service.js'
import {
  isStillEligible,
  selectEligible,
} from './issue-retention.repository.js'

const BATCH_SIZE = 100
const actor = { type: 'system' as const, id: 'team-issue-retention' }

async function enabled(organizationId: string) {
  const entitled = await resolveModuleEntitlements(organizationId)
  if (!entitled?.includes('issues')) return false
  const modules = await effectiveModules(organizationId, entitled)
  return modules.data?.includes('issues') ?? false
}

export async function archiveRetainedIssues(now = nowUnixSeconds()) {
  const candidates = await selectEligible(now, BATCH_SIZE)
  const modules = new Map<string, boolean>()
  let archived = 0,
    skipped = 0,
    failed = 0
  for (const candidate of candidates) {
    try {
      if (!modules.has(candidate.organizationId))
        modules.set(
          candidate.organizationId,
          await enabled(candidate.organizationId)
        )
      if (!modules.get(candidate.organizationId)) {
        skipped += 1
        continue
      }
      const changed = await transaction(async (tx) => {
        const locked = await tx.retrieveIssueForUpdate(
          candidate.tenantId,
          candidate.id
        )
        if (
          !locked?.teamId ||
          locked.archivedAt != null ||
          locked.deletedAt != null
        )
          return false
        if (
          !(await isStillEligible(
            tx.transactionClient,
            candidate,
            locked.teamId,
            now
          ))
        )
          return false
        return applyIssueArchive(tx, locked, true, actor, now, 'team-retention')
      })
      if (changed) archived += 1
      else skipped += 1
    } catch (error) {
      failed += 1
      getLogger('issue-retention').warn(
        { error, issueId: candidate.id },
        'Issue retention failed; the Issue was not archived'
      )
    }
  }
  return { checked: candidates.length, archived, skipped, failed }
}
