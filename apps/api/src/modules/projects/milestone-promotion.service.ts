import { createHash } from 'node:crypto'
import type {
  PromotionPlanInput,
  PromotionPreview,
  PromotionReceipt,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { update as moveIssue } from '../issues/issues.service.js'
import {
  getAccessibleProjectScope,
  evaluateProjectAccess,
  readableTeamIdsFor,
  effectiveTeamPrincipal,
  isEffectiveAdmin,
  type KnowledgeActor,
} from '../software/project-access.js'
import { canEditTeamIssue } from '../teams/index.js'
import { create as createProject } from './projects.service.js'
import * as repo from './milestone-promotion.repository.js'

type Viewer = {
  tenantId: string
  organizationId: string
  actor: KnowledgeActor
  userId: string
  membershipId?: string
  canMoveIssues: boolean
}
type Source = NonNullable<Awaited<ReturnType<typeof repo.source>>>
type Candidate = Awaited<ReturnType<typeof repo.candidates>>[number]
type Existing = NonNullable<Awaited<ReturnType<typeof repo.lookupPromotion>>>
type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

const failure = (code: Parameters<typeof getError>[0]) => ({
  data: null,
  error: getError(code),
})
const identity = ({
  id,
  key,
  name,
}: {
  id: string
  key: string
  name: string
}) => ({ id, key, name })
const timestamp = (seconds: bigint | null) =>
  seconds === null ? null : Number(seconds)
const visibility = (row: Source) =>
  row.project.visibility === 'organization' ? 'organization' : 'private'
const lead = (row: Source) => row.project.teams[0]?.team ?? null

function checksum(value: unknown) {
  return createHash('sha256')
    .update(
      JSON.stringify(value, (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value
      )
    )
    .digest('hex')
}

function stamp(row: Source) {
  return checksum([
    row.id,
    row.name,
    row.summary,
    row.updatedAt,
    row.startDate,
    row.targetDate,
    row.projectId,
    row.project.revision,
    row.project.visibility,
    row.project.archivedAt,
    lead(row)?.id,
    lead(row)?.status,
    lead(row)?.accessMode,
    row.project.initiativeLinks.map((item) => item.initiative.id),
  ])
}

function moveBarrier(
  issue: Candidate,
  teamId: string | null,
  canMove: boolean
) {
  if (!canMove) return 'You cannot move Issues.'
  if (issue.deletedAt != null || issue.archivedAt != null)
    return 'Archived or deleted work is excluded.'
  if ((issue.teamId ?? null) !== teamId)
    return 'The Issue needs an explicitly reviewed Team/workflow mapping.'
  if (issue.parentIssueId || issue._count.children)
    return 'This Issue has a parent or child. Move the hierarchy separately.'
  if (issue.clientVisible)
    return 'This Issue is visible in the client portal; moving it could change that access.'
  if (
    issue.cycleId ||
    issue.taskListId ||
    issue.releaseId ||
    issue.introducedInReleaseId
  )
    return 'This Issue has other project-specific links. Review them before moving it.'
  return null
}

async function sourceFor(
  viewer: Viewer,
  goalId: string,
  access: 'read' | 'write'
) {
  if (
    viewer.actor.kind !== 'person' ||
    viewer.actor.userId !== viewer.userId ||
    viewer.actor.denied
  )
    return null
  const row = await repo.source(viewer.tenantId, goalId)
  if (!row || row.project.archivedAt !== null) return null
  const allowed = await evaluateProjectAccess(row.project, viewer.actor, access)
  return allowed.allowed ? row : null
}

async function permittedInitiatives(
  viewer: Viewer,
  row: Source,
  teams: string[] | undefined
) {
  if (!row.project.initiativeLinks.length) return []
  const scope = await getAccessibleProjectScope(viewer.tenantId, viewer.actor)
  const eligible = row.project.initiativeLinks
    .map((link) => link.initiative)
    .filter(
      (initiative) =>
        initiative.archivedAt === null &&
        (!initiative.leadTeamId ||
          !teams ||
          teams.includes(initiative.leadTeamId))
    )
  if (!scope.unrestricted && eligible.length) {
    const links = await prisma.initiativeProject.findMany({
      where: {
        tenantId: viewer.tenantId,
        initiativeId: { in: eligible.map((initiative) => initiative.id) },
      },
      select: { initiativeId: true, projectId: true },
    })
    const hidden = new Set(
      links
        .filter((item) => !scope.readableIds.has(item.projectId))
        .map((item) => item.initiativeId)
    )
    return eligible
      .filter((item) => !hidden.has(item.id))
      .map(({ id, name }) => ({ id, name }))
  }
  return eligible.map(({ id, name }) => ({ id, name }))
}

async function canMoveTeamIssues(viewer: Viewer, teamId: string | null) {
  if (!viewer.canMoveIssues) return false
  if (!teamId || isEffectiveAdmin(viewer.actor)) return true
  const principal = effectiveTeamPrincipal(viewer.actor)
  return principal ? canEditTeamIssue(principal, teamId) : false
}

async function plan(viewer: Viewer, row: Source) {
  const teamId = lead(row)?.id ?? null
  const [teams, allowedToMove] = await Promise.all([
    readableTeamIdsFor(viewer.actor),
    canMoveTeamIssues(viewer, teamId),
  ])
  const [rows, initiatives] = await Promise.all([
    repo.candidates(viewer.tenantId, row.id, teams),
    permittedInitiatives(viewer, row, teams),
  ])
  const selected = rows.slice(0, 50)
  const snapshot = checksum([
    stamp(row),
    viewer.userId,
    initiatives.map((initiative) => initiative.id),
    selected.map((issue) => [
      issue.id,
      issue.revision,
      issue.title,
      issue.status,
      issue.teamId,
      issue._count,
      moveBarrier(issue, teamId, allowedToMove),
    ]),
  ])
  return {
    selected,
    initiatives,
    snapshot,
    hasMore: rows.length > 50,
    allowedToMove,
  }
}

async function serializeReceipt(
  viewer: Viewer,
  row: Source,
  existing: Existing
): Promise<PromotionReceipt | null> {
  const project = await repo.readProject(viewer.tenantId, existing.projectId)
  if (
    !project ||
    !(await evaluateProjectAccess(project, viewer.actor, 'read')).allowed
  )
    return null
  const teams = await readableTeamIdsFor(viewer.actor)
  const result: PromotionReceipt['issues'] = []
  for (const item of existing.moves) {
    const live = await repo.findIssue(viewer.tenantId, item.issueId)
    if (
      !live ||
      live.deletedAt != null ||
      (live.teamId && teams && !teams.includes(live.teamId)) ||
      (live.projectId !== row.projectId && live.projectId !== project.id)
    )
      continue
    result.push({
      id: item.issueId,
      originalIdentifier: item.originalIdentifier,
      currentIdentifier: live.identifier,
      status:
        item.status === 'moved'
          ? 'moved'
          : item.status === 'blocked'
            ? 'blocked'
            : 'pending',
      note: item.note,
    })
  }
  return {
    sourceGoal: identity(row),
    sourceProject: identity(row.project),
    project: identity(project),
    issues: result,
  }
}

export async function readMilestonePromotion(viewer: Viewer, goalId: string) {
  const row = await sourceFor(viewer, goalId, 'read')
  if (!row) return null
  const receipt = await repo.lookupPromotion(viewer.tenantId, goalId)
  return receipt ? serializeReceipt(viewer, row, receipt) : null
}

export async function readMilestoneOrigin(viewer: Viewer, projectId: string) {
  const receipt = await repo.lookupPromotionForProject(
    viewer.tenantId,
    projectId
  )
  return receipt ? readMilestonePromotion(viewer, receipt.goalId) : null
}

export async function previewMilestonePromotion(
  viewer: Viewer,
  goalId: string
): Promise<Result<PromotionPreview>> {
  const row = await sourceFor(viewer, goalId, 'write')
  if (!row) return failure('projects/goal-not-found')
  const team = lead(row)
  if (team && (team.status !== 'active' || team.accessMode !== 'open'))
    return failure('projects/milestone-promotion-team-unavailable')
  const [review, receipt] = await Promise.all([
    plan(viewer, row),
    repo.lookupPromotion(viewer.tenantId, goalId),
  ])
  return {
    data: {
      snapshot: review.snapshot,
      sourceGoal: identity(row),
      sourceProject: identity(row.project),
      team: team ? { id: team.id, name: team.name } : null,
      visibility: visibility(row),
      description: row.summary,
      startDate: timestamp(row.startDate),
      targetDate: timestamp(row.targetDate),
      initiatives: review.initiatives,
      hasMore: review.hasMore,
      issues: review.selected.map((item) => ({
        id: item.id,
        identifier: item.identifier,
        title: item.title,
        status: item.status,
        related: item._count.sourceRelations + item._count.targetRelations > 0,
        hasChildren: item._count.children > 0,
        reason: moveBarrier(item, team?.id ?? null, review.allowedToMove),
      })),
      receipt: receipt ? await serializeReceipt(viewer, row, receipt) : null,
    },
    error: null,
  }
}

class SourceChanged extends Error {}

export async function applyMilestonePromotion(
  viewer: Viewer,
  goalId: string,
  body: PromotionPlanInput
): Promise<Result<PromotionReceipt>> {
  const row = await sourceFor(viewer, goalId, 'write')
  if (!row) return failure('projects/goal-not-found')
  const existing = await repo.lookupPromotion(viewer.tenantId, goalId)
  if (existing) {
    const receipt = await serializeReceipt(viewer, row, existing)
    return receipt
      ? { data: receipt, error: null }
      : failure('projects/milestone-promotion-conflict')
  }
  const team = lead(row)
  if (team && (team.status !== 'active' || team.accessMode !== 'open'))
    return failure('projects/milestone-promotion-team-unavailable')
  const reviewed = await plan(viewer, row)
  const selected = reviewed.selected.filter((issue) =>
    body.selectedIssueIds.includes(issue.id)
  )
  if (
    body.snapshot !== reviewed.snapshot ||
    selected.length !== body.selectedIssueIds.length ||
    selected.some((issue) =>
      moveBarrier(issue, team?.id ?? null, reviewed.allowedToMove)
    ) ||
    !body.initiativeIds.every((id) =>
      reviewed.initiatives.some((initiative) => initiative.id === id)
    )
  )
    return failure('projects/milestone-promotion-conflict')

  const creationError = await createProject(
    viewer.organizationId,
    {
      name: body.name,
      key: body.key,
      description: body.description,
      startDate: body.startDate,
      targetDate: body.targetDate,
      visibility: visibility(row),
      ...(team ? { leadTeamId: team.id } : {}),
    },
    { userId: viewer.userId, membershipId: viewer.membershipId },
    async (tx, projectId) => {
      await repo.lockPromotionSource(tx, viewer.tenantId, goalId, row.projectId)
      const live = await repo.source(viewer.tenantId, goalId, tx)
      if (!live || stamp(live) !== stamp(row)) throw new SourceChanged()
      await repo.recordPromotion(tx, {
        tenantId: viewer.tenantId,
        goalId,
        sourceProjectId: row.projectId,
        projectId,
        initiativeIds: body.initiativeIds,
        createdByUserId: viewer.userId,
        createdAt: toDbUnixSeconds(nowUnixSeconds()),
        selected,
      })
    }
  ).then(
    (result) => result.error,
    (error: unknown) => {
      if (
        error instanceof SourceChanged ||
        (error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'P2002')
      )
        return getError('projects/milestone-promotion-conflict')
      throw error
    }
  )

  const receipt = await repo.lookupPromotion(viewer.tenantId, goalId)
  if (!receipt)
    return {
      data: null,
      error: creationError ?? getError('projects/milestone-promotion-conflict'),
    }
  // Another request may have won. Never apply a different selection to its Project.
  if (creationError) {
    const reused = await serializeReceipt(viewer, row, receipt)
    return reused
      ? { data: reused, error: null }
      : failure('projects/milestone-promotion-conflict')
  }
  return retryMilestonePromotionMoves(viewer, goalId)
}

export async function retryMilestonePromotionMoves(
  viewer: Viewer,
  goalId: string
): Promise<Result<PromotionReceipt>> {
  const row = await sourceFor(viewer, goalId, 'write')
  if (!row) return failure('projects/goal-not-found')
  const existing = await repo.lookupPromotion(viewer.tenantId, goalId)
  if (!existing) return failure('projects/milestone-promotion-conflict')
  const target = await repo.readProject(viewer.tenantId, existing.projectId)
  if (
    !target ||
    target.visibility !== visibility(row) ||
    (target.teams[0]?.teamId ?? null) !== (lead(row)?.id ?? null) ||
    !(await evaluateProjectAccess(target, viewer.actor, 'write')).allowed
  )
    return failure('projects/milestone-promotion-conflict')
  const [teams, allowedToMove] = await Promise.all([
    readableTeamIdsFor(viewer.actor),
    canMoveTeamIssues(viewer, target.teams[0]?.teamId ?? null),
  ])
  for (const item of existing.moves) {
    if (item.status === 'moved') continue
    const issue = await repo.findIssue(viewer.tenantId, item.issueId)
    if (
      !issue ||
      (issue.teamId && teams && !teams.includes(issue.teamId)) ||
      !allowedToMove
    )
      continue
    if (issue.projectId === target.id) {
      await repo.trackMove(viewer.tenantId, goalId, item.issueId, {
        status: 'moved',
        note: null,
        currentIdentifier: issue.identifier,
      })
      continue
    }
    const blocked = moveBarrier(
      issue,
      target.teams[0]?.teamId ?? null,
      allowedToMove
    )
    if (
      blocked ||
      issue.projectId !== row.projectId ||
      issue.goalId !== goalId ||
      issue.revision !== item.reviewedRevision
    ) {
      await repo.trackMove(viewer.tenantId, goalId, item.issueId, {
        status: 'blocked',
        note:
          blocked ??
          'Issue changed after review. Use the ordinary move flow to review it again.',
        currentIdentifier: issue.identifier,
      })
      continue
    }
    // The normal write preserves Issue history/aliases and rejects stale writes.
    const moved = await moveIssue(
      viewer.organizationId,
      item.issueId,
      {
        projectId: target.id,
        expectedRevision: item.reviewedRevision,
      },
      {
        actor: { type: 'user', id: viewer.userId },
        organizationId: viewer.organizationId,
        beforeLockedMutation: async (tx, locked) => {
          if (locked.goalId !== goalId || locked.projectId !== row.projectId)
            return getError('projects/milestone-promotion-conflict')
          await repo.lockPromotionMoveProjects(tx, viewer.tenantId, [
            row.projectId,
            target.id,
          ])
          const [old, destination, live] = await Promise.all([
            repo.readProject(viewer.tenantId, row.projectId, tx),
            repo.readProject(viewer.tenantId, target.id, tx),
            repo.findIssue(viewer.tenantId, locked.id, tx),
          ])
          if (
            !old ||
            !destination ||
            !live ||
            destination.visibility !== old.visibility ||
            (destination.teams[0]?.teamId ?? null) !==
              (old.teams[0]?.teamId ?? null) ||
            moveBarrier(
              live,
              destination.teams[0]?.teamId ?? null,
              allowedToMove
            )
          )
            return getError('projects/milestone-promotion-conflict')
          return null
        },
      }
    ).catch(() => null)
    await repo.trackMove(
      viewer.tenantId,
      goalId,
      item.issueId,
      moved?.data
        ? {
            status: 'moved',
            note: null,
            currentIdentifier: moved.data.identifier,
          }
        : {
            status: 'blocked',
            note:
              moved?.error?.message ??
              'The move did not finish. It can be retried safely.',
            currentIdentifier: issue.identifier,
          }
    )
  }
  const updated = await repo.lookupPromotion(viewer.tenantId, goalId)
  const receipt = updated ? await serializeReceipt(viewer, row, updated) : null
  return receipt
    ? { data: receipt, error: null }
    : failure('projects/milestone-promotion-conflict')
}
