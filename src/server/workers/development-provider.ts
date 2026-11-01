import { getLogger } from '../platform/logger.js'
import type { AutomationEventRow } from '../modules/automation/automation.serializers.js'
import * as workStructure from '../modules/work-structure/index.js'

const log = getLogger('development-provider')

function field(event: AutomationEventRow, key: string): string | null {
  if (typeof event.payload !== 'object' || event.payload === null) return null
  const value = (event.payload as Record<string, unknown>)[key]
  return typeof value === 'string' && value.length > 0 ? value : null
}

/**
 * Opt-in GitHub writes that follow Issue and pull request events. Permission
 * and removed-installation outcomes are audited and final; transient provider
 * errors throw so the event retries.
 */
export async function runProviderSideEffects(
  event: AutomationEventRow
): Promise<{ failed: boolean }> {
  try {
    // Loaded on demand: the Code module depends on automation (import cycle).
    const { auditProviderOutcome, closePullRequestsOnCancel, postLinkback } =
      await import('../modules/code/code.provider-actions.js')
    if (event.type === 'development.pull-request.opened') {
      const codePullRequestId = field(event, 'codePullRequestId')
      if (!codePullRequestId) return { failed: false }
      const outcome = await postLinkback({
        tenantId: event.tenantId,
        issueId: event.subjectId,
        projectId: field(event, 'projectId'),
        codePullRequestId,
      })
      if (
        outcome.status !== 'skipped' ||
        outcome.reason !== 'linkbacks-disabled'
      )
        if (outcome.status !== 'done' && outcome.status !== 'skipped')
          await auditProviderOutcome(
            event.tenantId,
            event.subjectId,
            'linkback',
            outcome
          )
    }
    if (
      event.type === 'work-item.updated' ||
      event.type === 'work-item.state-changed'
    ) {
      const { syncIssueOutbound } =
        await import('../modules/external-work-items/index.js')
      // Sole owner of GitHub outbound sync. A failure marks the event failed so
      // it retries, instead of being logged and dropped.
      await syncIssueOutbound(event.tenantId, event.subjectId)
    }
    if (event.type === 'work-item.state-changed') {
      const organizationId = field(event, 'organizationId')
      const toStatus = field(event, 'toStatus')
      if (!organizationId || !toStatus) return { failed: false }
      const states = await workStructure.listWorkflowStates(organizationId)
      if (states.error) return { failed: false }
      const target = states.data.find((state) => state.key === toStatus)
      if (target?.category !== 'canceled') return { failed: false }
      const outcome = await closePullRequestsOnCancel({
        tenantId: event.tenantId,
        issueId: event.subjectId,
        projectId: field(event, 'projectId'),
      })
      if (outcome.status !== 'skipped')
        await auditProviderOutcome(
          event.tenantId,
          event.subjectId,
          'cancel_closes_pull_request',
          outcome
        )
    }
    return { failed: false }
  } catch (error) {
    log.warn(
      { eventId: event.id, error },
      'development provider side effect failed'
    )
    return { failed: true }
  }
}
