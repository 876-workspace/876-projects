import { generateId } from '../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../platform/timestamps.js'
import { findDevelopmentRun, recordRun } from '../modules/automation/automation.repository.js'
import type { AutomationEventRow } from '../modules/automation/automation.serializers.js'
import type { AutomationAction } from '../modules/automation/automation.schemas.js'
import * as issues from '../modules/issues/index.js'
import * as workStructure from '../modules/work-structure/index.js'
import {
  INTEGRATION_ACTOR,
  type DevelopmentDeps,
} from './development-automation.js'

type Executor = (
  action: AutomationAction,
  rule: never,
  event: never,
  subject: never,
  ctx: {
    organizationId: string
    tenantId: string
    ruleId: string
    causationDepth: number
    actor: typeof INTEGRATION_ACTOR
  }
) => ReturnType<DevelopmentDeps['execute']>

/** Production wiring: real services, Issue changes attributed to the integration actor. */
export function buildDevelopmentDeps(
  execute: Executor,
  event: AutomationEventRow
): DevelopmentDeps {
  return {
    async loadIssue(organizationId, issueId) {
      const issue = await issues.retrieve(organizationId, issueId)
      if (issue.error || !issue.data) return null
      const states = await workStructure.listWorkflowStates(organizationId)
      if (states.error) return null
      const state = states.data.find((entry) => entry.key === issue.data.status)
      return {
        statusKey: issue.data.status,
        category: state?.category ?? 'unknown',
        assigneeUserId: issue.data.assigneeUserId ?? null,
      }
    },
    async categoryOfState(organizationId, stateKey) {
      const states = await workStructure.listWorkflowStates(organizationId)
      if (states.error) return null
      return states.data.find((entry) => entry.key === stateKey && !entry.archivedAt)?.category ?? null
    },
    // Loaded on demand: the Code and development-link modules depend on
    // automation, so importing them statically here would form a cycle.
    async linkedPullRequests(tenantId, issueId) {
      const links = await import('../modules/development-links/index.js')
      return links.listLinkedPullRequests(tenantId, issueId)
    },
    async resolveUserByGitHubId(tenantId, githubUserId) {
      const code = await import('../modules/code/code.user-links.js')
      return code.resolveUserByGitHubId(tenantId, githubUserId)
    },
    execute(action, ruleId, issueId, causationDepth, organizationId) {
      return execute(
        action,
        { id: ruleId } as never,
        event as never,
        { subjectType: 'work-item', subjectId: issueId, projectId: null, values: {} } as never,
        {
          organizationId,
          tenantId: event.tenantId,
          ruleId,
          causationDepth,
          actor: INTEGRATION_ACTOR,
        }
      )
    },
    findRun: (ruleId, deliveryId, issueId) =>
      findDevelopmentRun(ruleId, deliveryId, issueId),
    async recordRun(run) {
      const at = toDbUnixSeconds(nowUnixSeconds())
      try {
        await recordRun({
          id: generateId('automationRun'),
          tenantId: event.tenantId,
          ruleId: run.ruleId,
          eventId: run.eventId,
          status: run.status,
          errorCode: run.errorCode,
          attempt: run.attempt,
          responseCode: null,
          deliveryId: run.deliveryId,
          issueId: run.issueId,
          selectedReason: run.selectedReason,
          skipReason: run.skipReason,
          startedAt: at,
          finishedAt: at,
          durationMs: 0,
          createdAt: at,
        })
      } catch (error) {
        // A concurrent worker already recorded this delivery, rule and Issue.
        if ((error as { code?: string }).code !== 'P2002') throw error
      }
    },
  }
}
