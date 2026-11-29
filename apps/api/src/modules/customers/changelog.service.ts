import type { ZodError } from 'zod'

import { getPrisma } from './customers-db.repository.js'
import type {
  Approval,
  Deliverable,
  PrismaClient,
} from '../../db/generated/prisma/client.js'
import { getError, type ErrorOptions } from './kernel/errors.js'
import type { ServiceResult } from './kernel/result.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
} from './kernel/timestamps.js'
import type { ApprovalDecision } from './approvals.schemas.js'
import {
  getEngagementChangelogQuerySchema,
  type ClientChangelogEntryDto,
  type EngagementChangelogDto,
} from './changelog.schemas.js'
import {
  resolveGoalsMap,
  resolveReleaseIssues,
  resolveReleasesMap,
  resolveTenant,
  type HostIssue,
} from './host-reads.js'

export type ChangelogPrisma = Pick<
  PrismaClient,
  | 'tenant'
  | 'project'
  | 'engagement'
  | 'deliverable'
  | 'approval'
  | 'goal'
  | 'release'
  | 'issue'
>

export type ChangelogServiceDeps = {
  prisma?: ChangelogPrisma
  now?: () => number
}

function invalidQueryResult(
  error: ZodError
): { data: null; error: ReturnType<typeof getError> } {
  const issue = error.issues[0]
  const options: ErrorOptions = {
    ...(issue?.path.length ? { param: issue.path.join('.') } : {}),
    ...(issue?.message ? { description: issue.message } : {}),
    details: { issues: error.issues },
  }
  return {
    data: null,
    error: getError('projects/invalid-request', options),
  }
}

function pickPreferredDeliverableApproval(
  current: Approval | undefined,
  candidate: Approval
): Approval {
  const rank = (decision: string): number => {
    if (decision === 'approved') return 3
    if (decision === 'conditional') return 2
    if (decision === 'rejected') return 1
    return 0
  }
  if (!current) return candidate
  const rankDiff = rank(candidate.decision) - rank(current.decision)
  if (rankDiff !== 0) return rankDiff > 0 ? candidate : current
  const candidateTime = candidate.decidedAt ?? candidate.requestedAt
  const currentTime = current.decidedAt ?? current.requestedAt
  if (candidateTime !== currentTime) {
    return candidateTime > currentTime ? candidate : current
  }
  return candidate.id > current.id ? candidate : current
}

export function createChangelogService(deps: ChangelogServiceDeps = {}) {
  const db = (): ChangelogPrisma => deps.prisma ?? getPrisma()
  const nowSeconds = (): number =>
    Math.floor(deps.now ? deps.now() : nowUnixSeconds())

  return {
    async getEngagementChangelog(
      organizationId: string,
      engagementId: string,
      query: unknown = {}
    ): Promise<ServiceResult<EngagementChangelogDto>> {
      const parsed = getEngagementChangelogQuerySchema.safeParse(query ?? {})
      if (!parsed.success) {
        return invalidQueryResult(parsed.error)
      }

      const prisma = db()
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant) {
        return { data: null, error: getError('projects/tenant-not-found') }
      }

      const engagement = await prisma.engagement.findFirst({
        where: { id: engagementId, tenantId: tenant.id },
      })
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
            details: { engagementId },
          }),
        }
      }

      const rawDeliverables = await prisma.deliverable.findMany({
        where: {
          tenantId: tenant.id,
          engagementId: engagement.id,
          status: 'accepted',
          ...(parsed.data.projectId
            ? { projectId: parsed.data.projectId }
            : {}),
        },
      })

      const acceptedDeliverables = rawDeliverables.filter((row: Deliverable) => {
        if (row.tenantId !== tenant.id) return false
        if (row.engagementId !== engagement.id) return false
        if (row.status !== 'accepted') return false
        if (parsed.data.projectId && row.projectId !== parsed.data.projectId) {
          return false
        }
        return true
      })

      const approvalIds = [
        ...new Set(
          acceptedDeliverables
            .map((row) => row.acceptanceApprovalId)
            .filter(
              (id): id is string => typeof id === 'string' && id.length > 0
            )
        ),
      ]
      const unlinkedDeliverableIds = [
        ...new Set(
          acceptedDeliverables
            .filter(
              (row) =>
                typeof row.acceptanceApprovalId !== 'string' ||
                row.acceptanceApprovalId.length === 0
            )
            .map((row) => row.id)
        ),
      ]

      const [explicitApprovalRows, subjectApprovalRows] = await Promise.all([
        approvalIds.length > 0
          ? prisma.approval.findMany({
              where: {
                tenantId: tenant.id,
                id: { in: approvalIds },
              },
            })
          : Promise.resolve([] as Approval[]),
        unlinkedDeliverableIds.length > 0
          ? prisma.approval.findMany({
              where: {
                tenantId: tenant.id,
                subjectType: 'deliverable',
                subjectId: { in: unlinkedDeliverableIds },
              },
            })
          : Promise.resolve([] as Approval[]),
      ])

      const approvalsById = new Map<string, Approval>()
      for (const approval of explicitApprovalRows) {
        if (approval.tenantId === tenant.id) {
          approvalsById.set(approval.id, approval)
        }
      }

      const approvalsBySubjectId = new Map<string, Approval>()
      for (const approval of subjectApprovalRows) {
        if (approval.tenantId !== tenant.id) continue
        if (approval.subjectType !== 'deliverable') continue
        approvalsBySubjectId.set(
          approval.subjectId,
          pickPreferredDeliverableApproval(
            approvalsBySubjectId.get(approval.subjectId),
            approval
          )
        )
      }

      const ranked = acceptedDeliverables
        .map((row) => {
          const approval = row.acceptanceApprovalId
            ? (approvalsById.get(row.acceptanceApprovalId) ?? null)
            : (approvalsBySubjectId.get(row.id) ?? null)
          const updatedAt = fromDbUnixSeconds(row.updatedAt)
          const acceptedAt =
            approval?.decidedAt != null
              ? fromDbUnixSeconds(approval.decidedAt)
              : updatedAt
          return { row, approval, acceptedAt, updatedAt }
        })
        .sort((a, b) => {
          if (b.acceptedAt !== a.acceptedAt) return b.acceptedAt - a.acceptedAt
          if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt
          return a.row.id.localeCompare(b.row.id)
        })

      const totalCount = ranked.length
      const { limit, offset } = parsed.data
      const page = ranked.slice(offset, offset + limit)

      const pageGoalIds = page
        .map((item) => item.row.goalId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
      const pageReleaseIds = [
        ...new Set(
          page
            .map((item) => item.row.releaseId)
            .filter(
              (id): id is string => typeof id === 'string' && id.length > 0
            )
        ),
      ]

      const [goalsMap, releasesMap] = await Promise.all([
        resolveGoalsMap(tenant.id, pageGoalIds, prisma),
        resolveReleasesMap(tenant.id, pageReleaseIds, prisma),
      ])

      const resolvedReleaseIds = pageReleaseIds.filter((id) =>
        releasesMap.has(id)
      )
      const releaseIssuesEntries = await Promise.all(
        resolvedReleaseIds.map(async (releaseId) => {
          const issues = await resolveReleaseIssues(tenant.id, releaseId, prisma)
          return [releaseId, issues] as const
        })
      )
      const releaseIssuesById = new Map<string, HostIssue[]>(
        releaseIssuesEntries
      )

      const entries: ClientChangelogEntryDto[] = page.map(
        ({ row, approval, acceptedAt }) => {
          const resolvedGoal = row.goalId
            ? (goalsMap.get(row.goalId) ?? null)
            : null
          const goal =
            resolvedGoal && resolvedGoal.clientVisible ? resolvedGoal : null
          const release = row.releaseId
            ? (releasesMap.get(row.releaseId) ?? null)
            : null
          const issues = release
            ? (releaseIssuesById.get(release.id) ?? [])
                .filter(
                  (issue) => issue.archivedAt === null && issue.deletedAt === null
                )
                .map((issue) => ({
                  id: issue.id,
                  identifier: issue.identifier,
                  title: issue.title,
                }))
            : []

          return {
            deliverableId: row.id,
            name: row.name,
            description: row.description,
            projectId: row.projectId,
            acceptedAt,
            approvalDecision: approval
              ? (approval.decision as ApprovalDecision)
              : null,
            approvalExceptions: approval?.exceptions ?? null,
            previewUrl: row.previewUrl ?? null,
            goal: goal ? { id: goal.id, name: goal.name } : null,
            release: release
              ? {
                  id: release.id,
                  name: release.name,
                  description: release.description ?? null,
                  status: release.status,
                  releaseDate: nullableFromDbUnixSeconds(release.releaseDate),
                  releasedAt: nullableFromDbUnixSeconds(release.releasedAt),
                }
              : null,
            issues,
          }
        }
      )

      return {
        data: {
          object: 'projects.engagement-changelog',
          engagementId: engagement.id,
          engagementKey: `ENG-${engagement.number}`,
          engagementName: engagement.name,
          generatedAt: nowSeconds(),
          entries,
          hasMore: offset + entries.length < totalCount,
          totalCount,
        },
        error: null,
      }
    },
  }
}

export type ChangelogService = ReturnType<typeof createChangelogService>
