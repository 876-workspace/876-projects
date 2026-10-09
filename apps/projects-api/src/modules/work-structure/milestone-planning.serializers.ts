import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  MilestoneAcceptanceCriterion,
  MilestoneDependency,
  MilestoneSection,
} from '../../db/generated/prisma/client.js'

export function serializeMilestoneSection(row: MilestoneSection) {
  return {
    object: 'projects.milestone-section' as const,
    id: row.id,
    tenantId: row.tenantId,
    milestoneId: row.milestoneId,
    key: row.key,
    title: row.title,
    bodyMarkdown: row.bodyMarkdown,
    position: row.position,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeMilestoneCriterion(row: MilestoneAcceptanceCriterion) {
  return {
    object: 'projects.milestone-acceptance-criterion' as const,
    id: row.id,
    tenantId: row.tenantId,
    milestoneId: row.milestoneId,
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

export function serializeMilestoneDependency(row: MilestoneDependency) {
  return {
    object: 'projects.milestone-dependency' as const,
    id: row.id,
    tenantId: row.tenantId,
    predecessorMilestoneId: row.predecessorMilestoneId,
    successorMilestoneId: row.successorMilestoneId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
