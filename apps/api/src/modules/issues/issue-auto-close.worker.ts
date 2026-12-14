import { getLogger } from '../../platform/logger.js'
import { resolveModuleEntitlements } from '../../platform/module-entitlements.js'
import type { CoreTeamPerson } from '../../platform/team-identity.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { effectiveModules } from '../module-state/index.js'
import {
  autoCloseCandidates,
  stillAutoCloseEligible,
} from './issue-auto-close.repository.js'
import { update } from './issues.service.js'
import { notifyOfAutomaticClose } from './issue-auto-close.notifications.js'

const BATCH_SIZE = 50
const actor = { type: 'system' as const, id: 'team-issue-auto-close' }

async function enabled(organizationId: string) {
  const entitled = await resolveModuleEntitlements(organizationId)
  if (!entitled?.includes('issues')) return false
  const modules = await effectiveModules(organizationId, entitled)
  return modules.data?.includes('issues') ?? false
}

export async function closeStaleIssues(now = nowUnixSeconds()) {
  const candidates = await autoCloseCandidates(now, BATCH_SIZE)
  const directories = new Map<string, Promise<CoreTeamPerson[]>>()
  const modules = new Map<string, boolean>()
  let closed = 0,
    skipped = 0,
    failed = 0,
    notificationFailures = 0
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
      const result = await update(
        candidate.organizationId,
        candidate.id,
        {
          status: candidate.destinationKey,
          expectedRevision: candidate.revision,
        },
        {
          actor,
          organizationId: candidate.organizationId,
          confirmAutomaticClose: (tx) =>
            stillAutoCloseEligible(tx, candidate, now),
        }
      )
      if (result.error || !result.data) {
        // Races and workflow-required fields/transition denials leave the record unchanged.
        if ((result.error?.httpStatus ?? 500) < 500) skipped += 1
        else failed += 1
        continue
      }
      closed += 1
      try {
        await notifyOfAutomaticClose(candidate, result.data, directories)
      } catch (error) {
        notificationFailures += 1
        getLogger('issue-auto-close').warn(
          { error, issueId: candidate.id },
          'Could not deliver automatic closure notifications'
        )
      }
    } catch (error) {
      failed += 1
      getLogger('issue-auto-close').warn(
        { error, issueId: candidate.id },
        'Automatic closure failed'
      )
    }
  }
  return {
    checked: candidates.length,
    closed,
    skipped,
    failed,
    notificationFailures,
  }
}
