import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  GoalAcceptanceCriterion,
  GoalDependency,
  GoalSection,
} from '../../db/generated/prisma/client.js'

export function serializeGoalSection(row: GoalSection) {
  return {
    object: 'projects.goal-section' as const,
    id: row.id,
    tenantId: row.tenantId,
    goalId: row.goalId,
    key: row.key,
    title: row.title,
    bodyMarkdown: row.bodyMarkdown,
    position: row.position,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeGoalCriterion(row: GoalAcceptanceCriterion) {
  return {
    object: 'projects.goal-acceptance-criterion' as const,
    id: row.id,
    tenantId: row.tenantId,
    goalId: row.goalId,
    description: row.description,
    position: row.position,
    status: row.status,
    verifiedAt:
      row.verifiedAt === null ? null : fromDbUnixSeconds(row.verifiedAt),
    verifiedByUserId: row.verifiedByUserId,
    verifiedByExecutionId: row.verifiedByExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeGoalDependency(row: GoalDependency) {
  return {
    object: 'projects.goal-dependency' as const,
    id: row.id,
    tenantId: row.tenantId,
    predecessorGoalId: row.predecessorGoalId,
    successorGoalId: row.successorGoalId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
