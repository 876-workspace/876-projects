import {
  INITIATIVE_MAX_DEPTH,
  type UpdateDraftContext,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { visibleProjectIds } from '../initiatives/initiative-visibility.js'
import { approvedHighlight } from '../releases/release-shipped.js'
import {
  captureProgressSnapshot,
  type StatusProgressSnapshot,
} from './coordination.progress.js'
import * as repository from './coordination.repository.js'
import type { GetDraftContextQuery } from './coordination.schemas.js'
import type { ServiceResult } from './coordination.service.js'
import {
  resolveSubject,
  type CoordinationSubject,
  type CoordinationSubjectType,
} from './coordination.subject.js'
import { tenantFor } from './coordination.tenant.js'

const MAX_EVIDENCE_ITEMS = 100

type TreeRow = { id: string }
type LinkRow = { project_id: string }

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asStringOrNull(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  return null
}

function numberAt(obj: unknown, path: readonly string[]): number | null {
  let cursor: unknown = obj
  for (const key of path) {
    const rec = asRecord(cursor)
    if (!rec) return null
    cursor = rec[key]
  }
  return typeof cursor === 'number' && Number.isFinite(cursor) ? cursor : null
}

function diffNumber(
  previous: unknown,
  current: unknown,
  path: readonly string[]
): number | null {
  const prev = numberAt(previous, path)
  const curr = numberAt(current, path)
  if (prev === null || curr === null) return null
  return Math.round((curr - prev) * 10_000) / 10_000
}

async function resolveScopeIds(
  tenantId: string,
  subject: CoordinationSubject
): Promise<{ initiativeIds: string[]; projectIds: string[] }> {
  if (subject.type === 'project') {
    return { initiativeIds: [], projectIds: [subject.projectId] }
  }
  const tree = await prisma.$queryRaw<TreeRow[]>`
    WITH RECURSIVE tree AS (
      SELECT id, 1 AS depth
      FROM projects_initiatives
      WHERE tenant_id = ${tenantId} AND id = ${subject.id}
      UNION ALL
      SELECT c.id, tree.depth + 1
      FROM projects_initiatives c
      JOIN tree ON c.parent_initiative_id = tree.id
      WHERE c.tenant_id = ${tenantId}
        AND c.archived_at IS NULL
        AND tree.depth < ${INITIATIVE_MAX_DEPTH}
    )
    SELECT id FROM tree`
  const initiativeIds = [...new Set(tree.map((row) => row.id))]
  if (initiativeIds.length === 0) {
    return { initiativeIds: [subject.id], projectIds: [] }
  }
  const links = await prisma.$queryRaw<LinkRow[]>`
    SELECT DISTINCT ip.project_id
    FROM projects_initiative_projects ip
    JOIN projects_projects p
      ON p.tenant_id = ip.tenant_id AND p.id = ip.project_id
    WHERE ip.tenant_id = ${tenantId}
      AND ip.initiative_id = ANY(${initiativeIds}::text[])
      AND p.archived_at IS NULL`
  const rawProjectIds = links.map((row) => row.project_id)
  const projectIds = await visibleProjectIds(tenantId, rawProjectIds)
  return { initiativeIds, projectIds }
}

function computeProgressDelta(
  organizationId: string,
  subject: CoordinationSubject,
  previous: StatusProgressSnapshot | null,
  current: StatusProgressSnapshot | null
): UpdateDraftContext['progressDelta'] {
  const link =
    subject.type === 'initiative'
      ? `/v1/organizations/${organizationId}/initiatives/${subject.id}/rollup`
      : `/v1/organizations/${organizationId}/projects/${subject.id}/progress`
  const countRatioDelta = diffNumber(previous, current, ['work', 'countRatio'])
  const directPercentageDelta = diffNumber(previous, current, ['percentage'])
  const percentageDelta =
    directPercentageDelta !== null
      ? Math.round(directPercentageDelta * 100) / 100
      : countRatioDelta !== null
        ? Math.round(countRatioDelta * 10_000) / 100
        : null

  return {
    recordId: subject.id,
    link,
    previous,
    current,
    workCompletedDelta: diffNumber(previous, current, ['work', 'completed']),
    workTotalDelta: diffNumber(previous, current, ['work', 'total']),
    countRatioDelta,
    percentageDelta,
    runsCompletedDelta: diffNumber(previous, current, ['runs', 'completed']),
    runsFailedDelta: diffNumber(previous, current, ['runs', 'failed']),
    verificationVerifiedDelta: diffNumber(previous, current, [
      'verification',
      'verified',
    ]),
    documentationCurrentDelta: diffNumber(previous, current, [
      'documentation',
      'current',
    ]),
    documentationPendingDelta: diffNumber(previous, current, [
      'documentation',
      'pending',
    ]),
  }
}

export async function getDraftContext(
  organizationId: string,
  projectRef: string,
  query: GetDraftContextQuery,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<UpdateDraftContext>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const resolved = await resolveSubject(tenant.tenantId, type, projectRef)
  if (resolved.error) return { data: null, error: resolved.error }
  const { tenantId } = tenant
  const { subject } = resolved

  const latestUpdate = await repository.latestStatusUpdate(
    prisma,
    tenantId,
    subject.type,
    subject.id
  )
  const lastUpdatePublishedAt =
    latestUpdate?.publishedAt !== null &&
    latestUpdate?.publishedAt !== undefined
      ? Number(latestUpdate.publishedAt)
      : null
  const since =
    query.since !== undefined ? query.since : (lastUpdatePublishedAt ?? 0)
  const sinceDb = toDbUnixSeconds(since)
  const until = nowUnixSeconds()

  const { initiativeIds, projectIds } = await resolveScopeIds(tenantId, subject)

  const activityOr: {
    entityType: string
    entityId: { in: string[] }
    eventType: { in: string[] }
  }[] = []
  if (projectIds.length > 0) {
    activityOr.push({
      entityType: 'project',
      entityId: { in: projectIds },
      eventType: {
        in: [
          'project.status_changed',
          'project.dates_changed',
          'project.health_changed',
        ],
      },
    })
  }
  if (initiativeIds.length > 0) {
    activityOr.push({
      entityType: 'initiative',
      entityId: { in: initiativeIds },
      eventType: {
        in: [
          'initiative.status_changed',
          'initiative.dates_changed',
          'initiative.health_changed',
        ],
      },
    })
  }

  const [
    projectsMeta,
    initiativesMeta,
    activityEvents,
    issueEvents,
    goalEvents,
    runs,
    checks,
    criteria,
    mergedPrs,
    obligations,
    releases,
    productionDeployments,
    currentProgress,
  ] = await Promise.all([
    projectIds.length > 0
      ? prisma.project.findMany({
          where: { tenantId, id: { in: projectIds } },
          select: { id: true, key: true, name: true },
        })
      : Promise.resolve([]),
    initiativeIds.length > 0
      ? prisma.initiative.findMany({
          where: { tenantId, id: { in: initiativeIds } },
          select: { id: true, slug: true, name: true },
        })
      : Promise.resolve([]),
    activityOr.length > 0
      ? prisma.activityEvent.findMany({
          where: {
            tenantId,
            createdAt: { gte: sinceDb },
            OR: activityOr,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.issueEvent.findMany({
          where: {
            tenantId,
            createdAt: { gte: sinceDb },
            type: { in: ['status-changed', 'due-date-changed'] },
            issue: {
              is: {
                tenantId,
                projectId: { in: projectIds },
                deletedAt: null,
              },
            },
          },
          select: {
            id: true,
            issueId: true,
            type: true,
            fromValue: true,
            toValue: true,
            createdAt: true,
            issue: { select: { identifier: true, title: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.goalEvent.findMany({
          where: {
            tenantId,
            createdAt: { gte: sinceDb },
            type: {
              in: [
                'status-changed',
                'target-date-changed',
                'start-date-changed',
                'dates-changed',
              ],
            },
            goal: {
              is: {
                tenantId,
                projectId: { in: projectIds },
                deletedAt: null,
              },
            },
          },
          select: {
            id: true,
            goalId: true,
            type: true,
            fromValue: true,
            toValue: true,
            createdAt: true,
            goal: { select: { projectId: true, key: true, name: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.run.findMany({
          where: {
            tenantId,
            projectId: { in: projectIds },
            status: { in: ['completed', 'failed'] },
            OR: [
              { completedAt: { gte: sinceDb } },
              { updatedAt: { gte: sinceDb } },
            ],
          },
          select: {
            id: true,
            projectId: true,
            issueId: true,
            number: true,
            title: true,
            status: true,
            result: true,
            summary: true,
            completionSummary: true,
            completedAt: true,
            updatedAt: true,
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.verification.findMany({
          where: {
            tenantId,
            OR: [
              { verifiedAt: { gte: sinceDb } },
              { updatedAt: { gte: sinceDb } },
            ],
            run: {
              is: {
                tenantId,
                projectId: { in: projectIds },
                status: { not: 'canceled' },
              },
            },
          },
          select: {
            id: true,
            name: true,
            status: true,
            runId: true,
            verifiedAt: true,
            updatedAt: true,
            run: { select: { projectId: true, issueId: true } },
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.issueAcceptanceCriterion.findMany({
          where: {
            tenantId,
            OR: [
              { verifiedAt: { gte: sinceDb } },
              { updatedAt: { gte: sinceDb } },
            ],
            issue: {
              is: {
                tenantId,
                projectId: { in: projectIds },
                deletedAt: null,
                workflowState: { is: { category: { not: 'canceled' } } },
              },
            },
          },
          select: {
            id: true,
            description: true,
            status: true,
            issueId: true,
            verifiedAt: true,
            updatedAt: true,
            issue: { select: { projectId: true } },
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.codePullRequest.findMany({
          where: {
            tenantId,
            state: 'merged',
            AND: [
              {
                OR: [
                  { mergedAt: { gte: sinceDb } },
                  { mergedAt: null, updatedAt: { gte: sinceDb } },
                ],
              },
              {
                OR: [
                  {
                    developmentLinks: {
                      some: {
                        tenantId,
                        workItem: {
                          projectId: { in: projectIds },
                          deletedAt: null,
                        },
                      },
                    },
                  },
                  {
                    repository: {
                      projectLinks: {
                        some: {
                          tenantId,
                          projectId: { in: projectIds },
                        },
                      },
                    },
                  },
                ],
              },
            ],
          },
          select: {
            id: true,
            repositoryId: true,
            number: true,
            title: true,
            url: true,
            mergedAt: true,
            updatedAt: true,
          },
          orderBy: [
            { mergedAt: 'desc' },
            { updatedAt: 'desc' },
            { id: 'desc' },
          ],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.reconciliationObligation.findMany({
          where: {
            tenantId,
            projectId: { in: projectIds },
            updatedAt: { gte: sinceDb },
          },
          select: {
            id: true,
            projectId: true,
            runId: true,
            sourceRef: true,
            status: true,
            updatedAt: true,
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.release.findMany({
          where: {
            tenantId,
            projectId: { in: projectIds },
            status: 'released',
            OR: [
              { releasedAt: { gte: sinceDb } },
              { releasedAt: null, updatedAt: { gte: sinceDb } },
            ],
          },
          select: {
            id: true,
            projectId: true,
            releaseUnitId: true,
            version: true,
            channel: true,
            status: true,
            notes: true,
            releasedAt: true,
            updatedAt: true,
            releaseUnit: { select: { tagPrefix: true } },
          },
          orderBy: [
            { releasedAt: 'desc' },
            { updatedAt: 'desc' },
            { id: 'desc' },
          ],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    projectIds.length > 0
      ? prisma.deployment.findMany({
          where: {
            tenantId,
            environment: 'production',
            status: 'succeeded',
            release: { projectId: { in: projectIds } },
            OR: [
              { finishedAt: { gte: sinceDb } },
              { finishedAt: null, startedAt: { gte: sinceDb } },
            ],
          },
          select: {
            id: true,
            releaseId: true,
            edition: true,
            provider: true,
            status: true,
            url: true,
            startedAt: true,
            finishedAt: true,
            release: {
              select: {
                projectId: true,
                releaseUnitId: true,
                version: true,
                notes: true,
                releaseUnit: { select: { tagPrefix: true } },
              },
            },
          },
          orderBy: [
            { finishedAt: 'desc' },
            { startedAt: 'desc' },
            { id: 'desc' },
          ],
          take: MAX_EVIDENCE_ITEMS,
        })
      : Promise.resolve([]),
    captureProgressSnapshot(tenantId, subject),
  ])

  const projectById = new Map(projectsMeta.map((p) => [p.id, p]))
  const initiativeById = new Map(initiativesMeta.map((i) => [i.id, i]))

  const statusChanges: UpdateDraftContext['statusChanges'] = []
  const dateMoves: UpdateDraftContext['dateMoves'] = []
  const healthChanges: UpdateDraftContext['healthChanges'] = []

  for (const event of activityEvents) {
    const meta = asRecord(event.metadata)
    const from = asStringOrNull(meta?.from)
    const to = asStringOrNull(meta?.to)
    const field = asStringOrNull(meta?.field)
    const occurredAt = Number(event.createdAt)
    const isInitiative = event.entityType === 'initiative'
    const recordType = isInitiative ? 'initiative' : 'project'
    const project = !isInitiative ? projectById.get(event.entityId) : undefined
    const initiative = isInitiative
      ? initiativeById.get(event.entityId)
      : undefined
    const identifier = isInitiative
      ? (initiative?.slug ?? null)
      : (project?.key ?? null)
    const title = isInitiative
      ? (initiative?.name ?? null)
      : (project?.name ?? null)
    const link = isInitiative
      ? `/v1/organizations/${organizationId}/initiatives/${event.entityId}`
      : `/v1/organizations/${organizationId}/projects/${event.entityId}`

    if (
      event.eventType === 'project.status_changed' ||
      event.eventType === 'initiative.status_changed'
    ) {
      statusChanges.push({
        id: event.id,
        recordId: event.entityId,
        recordType,
        identifier,
        title,
        from,
        to,
        occurredAt,
        link,
      })
    } else if (
      event.eventType === 'project.dates_changed' ||
      event.eventType === 'initiative.dates_changed'
    ) {
      dateMoves.push({
        id: event.id,
        recordId: event.entityId,
        recordType,
        identifier,
        title,
        field,
        from,
        to,
        occurredAt,
        link,
      })
    } else if (
      event.eventType === 'project.health_changed' ||
      event.eventType === 'initiative.health_changed'
    ) {
      healthChanges.push({
        id: event.id,
        recordId: event.entityId,
        recordType,
        title,
        from,
        to,
        occurredAt,
        link,
      })
    }
  }

  for (const event of issueEvents) {
    const link = `/v1/organizations/${organizationId}/issues/${event.issueId}`
    const occurredAt = Number(event.createdAt)
    if (event.type === 'status-changed') {
      statusChanges.push({
        id: event.id,
        recordId: event.issueId,
        recordType: 'issue',
        identifier: event.issue.identifier,
        title: event.issue.title,
        from: event.fromValue,
        to: event.toValue,
        occurredAt,
        link,
      })
    } else if (event.type === 'due-date-changed') {
      dateMoves.push({
        id: event.id,
        recordId: event.issueId,
        recordType: 'issue',
        identifier: event.issue.identifier,
        title: event.issue.title,
        field: 'dueDate',
        from: event.fromValue,
        to: event.toValue,
        occurredAt,
        link,
      })
    }
  }

  for (const event of goalEvents) {
    const link = `/v1/organizations/${organizationId}/projects/${event.goal.projectId}/goals/${event.goalId}`
    const occurredAt = Number(event.createdAt)
    if (event.type === 'status-changed') {
      statusChanges.push({
        id: event.id,
        recordId: event.goalId,
        recordType: 'goal',
        identifier: event.goal.key,
        title: event.goal.name,
        from: event.fromValue,
        to: event.toValue,
        occurredAt,
        link,
      })
    } else {
      dateMoves.push({
        id: event.id,
        recordId: event.goalId,
        recordType: 'goal',
        identifier: event.goal.key,
        title: event.goal.name,
        field: event.type === 'start-date-changed' ? 'startDate' : 'targetDate',
        from: event.fromValue,
        to: event.toValue,
        occurredAt,
        link,
      })
    }
  }

  statusChanges.sort(
    (a, b) => b.occurredAt - a.occurredAt || b.id.localeCompare(a.id)
  )
  dateMoves.sort(
    (a, b) => b.occurredAt - a.occurredAt || b.id.localeCompare(a.id)
  )
  healthChanges.sort(
    (a, b) => b.occurredAt - a.occurredAt || b.id.localeCompare(a.id)
  )

  const serializedRuns: UpdateDraftContext['runs'] = runs.map((row) => ({
    id: row.id,
    recordId: row.id,
    projectId: row.projectId,
    issueId: row.issueId,
    number: row.number,
    title: row.title,
    status: row.status === 'failed' ? 'failed' : 'completed',
    result: row.result,
    summary: row.completionSummary ?? row.summary,
    provenance: 'untrusted-external',
    occurredAt: Number(row.completedAt ?? row.updatedAt),
    link: `/v1/organizations/${organizationId}/runs/${row.id}`,
  }))

  const verifications: UpdateDraftContext['verifications'] = [
    // The query only matches Verifications on a Run, so the guard never drops a row.
    ...checks.flatMap((row): UpdateDraftContext['verifications'] =>
      row.run
        ? [
            {
              id: row.id,
              recordId: row.id,
              kind: 'check',
              projectId: row.run.projectId,
              issueId: row.run.issueId,
              runId: row.runId,
              name: row.name,
              status: row.status,
              occurredAt: Number(row.verifiedAt ?? row.updatedAt),
              link: `/v1/organizations/${organizationId}/runs/${row.runId}/verifications/${row.id}`,
            },
          ]
        : []
    ),
    ...criteria.map((row): UpdateDraftContext['verifications'][number] => ({
      id: row.id,
      recordId: row.id,
      kind: 'acceptance-criterion',
      projectId: row.issue.projectId ?? '',
      issueId: row.issueId,
      runId: null,
      name: row.description.slice(0, 200),
      status: row.status,
      occurredAt: Number(row.verifiedAt ?? row.updatedAt),
      link: `/v1/organizations/${organizationId}/issues/${row.issueId}/acceptance-criteria/${row.id}`,
    })),
  ]
    .sort((a, b) => b.occurredAt - a.occurredAt || b.id.localeCompare(a.id))
    .slice(0, MAX_EVIDENCE_ITEMS)

  const mergedPullRequests: UpdateDraftContext['mergedPullRequests'] =
    mergedPrs.map((row) => ({
      id: row.id,
      recordId: row.id,
      repositoryId: row.repositoryId,
      number: row.number,
      title: row.title,
      url: row.url,
      provenance: 'untrusted-external',
      mergedAt: Number(row.mergedAt ?? row.updatedAt),
      link:
        row.url ||
        `/v1/organizations/${organizationId}/repositories/${row.repositoryId}`,
    }))

  const docsObligations: UpdateDraftContext['docsObligations'] =
    obligations.map((row) => ({
      id: row.id,
      recordId: row.id,
      projectId: row.projectId,
      runId: row.runId,
      sourceRef: row.sourceRef,
      status: row.status,
      occurredAt: Number(row.updatedAt),
      link: `/v1/organizations/${organizationId}/runs/${row.runId}`,
    }))

  const serializedReleases: UpdateDraftContext['releases'] = releases.map(
    (row) => ({
      id: row.id,
      recordId: row.id,
      projectId: row.projectId,
      releaseUnitId: row.releaseUnitId,
      unit: row.releaseUnit.tagPrefix,
      version: row.version,
      channel: row.channel,
      status: row.status,
      headline: approvedHighlight(row.notes),
      releasedAt: Number(row.releasedAt ?? row.updatedAt),
      link: `/v1/organizations/${organizationId}/projects/${row.projectId}/releases/${row.id}`,
    })
  )

  const serializedDeployments: UpdateDraftContext['productionDeployments'] =
    productionDeployments.map((row) => ({
      id: row.id,
      recordId: row.id,
      projectId: row.release.projectId,
      releaseId: row.releaseId,
      releaseUnitId: row.release.releaseUnitId,
      unit: row.release.releaseUnit.tagPrefix,
      version: row.release.version,
      edition: row.edition,
      provider: row.provider,
      status: row.status,
      url: row.url,
      headline: approvedHighlight(row.release.notes),
      deployedAt: Number(row.finishedAt ?? row.startedAt),
      link: `/v1/organizations/${organizationId}/projects/${row.release.projectId}/releases/${row.releaseId}`,
    }))

  const previousProgress =
    (latestUpdate?.progress as StatusProgressSnapshot | null) ?? null

  return {
    data: {
      object: 'projects.update-draft-context',
      subjectType: subject.type,
      subjectId: subject.id,
      since,
      until,
      lastUpdateId: latestUpdate?.id ?? null,
      lastUpdatePublishedAt,
      statusChanges: statusChanges.slice(0, MAX_EVIDENCE_ITEMS),
      dateMoves: dateMoves.slice(0, MAX_EVIDENCE_ITEMS),
      healthChanges: healthChanges.slice(0, MAX_EVIDENCE_ITEMS),
      runs: serializedRuns,
      verifications,
      mergedPullRequests,
      docsObligations,
      releases: serializedReleases,
      productionDeployments: serializedDeployments,
      progressDelta: computeProgressDelta(
        organizationId,
        subject,
        previousProgress,
        currentProgress
      ),
    },
    error: null,
  }
}
