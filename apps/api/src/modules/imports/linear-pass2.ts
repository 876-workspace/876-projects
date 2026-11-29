import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as comments from '../comments/index.js'
import * as initiatives from '../initiatives/index.js'
import * as issues from '../issues/index.js'
import * as teams from '../teams/index.js'
import * as workStructure from '../work-structure/index.js'
import type { ImportWorkItem } from './import.types.js'
import { copyLinearAttachment } from './linear-attachments.js'
import type { LinearPerson, LinearRefs } from './linear-import.types.js'
import type { ReportBuilder } from './linear-report.js'

const PROVIDER = 'linear'
type LinkKind =
  | 'initiative'
  | 'initiative-project'
  | 'milestone'
  | 'comment'
  | 'attachment'

export type Pass2Item = {
  ref: string
  issueId: string
  linear: NonNullable<ImportWorkItem['linear']>
}

export type Pass2Context = {
  organizationId: string
  tenantId: string
  refs: LinearRefs
  people: LinearPerson[]
  report: ReportBuilder
  items: Pass2Item[]
  fetchImpl?: typeof fetch
}

const INITIATIVE_STATUS: Record<string, string> = {
  planned: 'planned',
  active: 'active',
  completed: 'completed',
}

function findLink(tenantId: string, kind: LinkKind, externalId: string) {
  return prisma.externalImportLink.findUnique({
    where: {
      tenantId_provider_kind_externalId: {
        tenantId,
        provider: PROVIDER,
        kind,
        externalId,
      },
    },
  })
}

function createLink(
  tenantId: string,
  kind: LinkKind,
  externalId: string,
  entityId: string,
  importedAt = toDbUnixSeconds(nowUnixSeconds())
) {
  return prisma.externalImportLink.create({
    data: {
      id: generateId('externalImportLink'),
      tenantId,
      provider: PROVIDER,
      kind,
      externalId,
      entityId,
      importedAt,
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
    },
  })
}

function touchLink(id: string, importedAt: bigint) {
  return prisma.externalImportLink.update({
    where: { id },
    data: { importedAt },
  })
}

async function projectForLinearId(
  ctx: Pass2Context,
  linearProjectId: string
): Promise<{ id: string; name: string } | null> {
  const ref = ctx.refs.projects.find((project) => project.id === linearProjectId)
  if (!ref) return null
  return prisma.project.findFirst({
    where: { tenantId: ctx.tenantId, name: { equals: ref.name, mode: 'insensitive' } },
    select: { id: true, name: true },
  })
}

/** Project to Team memberships from each Linear project's teams. */
async function importProjectTeams(ctx: Pass2Context): Promise<void> {
  for (const linearProject of ctx.refs.projects) {
    const project = await projectForLinearId(ctx, linearProject.id)
    for (const teamKey of linearProject.teamKeys) {
      const sourceId = `${linearProject.id}:${teamKey}`
      if (!project) {
        ctx.report.record('projectTeams', sourceId, 'failed', `No Project matches '${linearProject.name}'.`)
        continue
      }
      const team = await prisma.team.findFirst({
        where: { tenantId: ctx.tenantId, key: teamKey, status: 'active' },
        select: { id: true },
      })
      if (!team) {
        ctx.report.record('projectTeams', sourceId, 'failed', `No active Team matches '${teamKey}'.`)
        continue
      }
      const outcome = await teams.importProjectTeamMembership(ctx.tenantId, project.id, team.id)
      if (outcome === 'created') ctx.report.record('projectTeams', sourceId, 'created')
      else ctx.report.record('projectTeams', sourceId, 'skipped', 'Team is already a member of the Project.')
    }
  }
}

async function importInitiatives(ctx: Pass2Context): Promise<void> {
  for (const source of ctx.refs.initiatives) {
    const status = INITIATIVE_STATUS[(source.status ?? '').toLowerCase()] ?? 'proposed'
    const body = {
      name: source.name.slice(0, 120),
      ...(source.description ? { description: source.description } : {}),
      status: status as 'planned' | 'active' | 'completed' | 'proposed',
      ...(source.targetDate ? { targetDate: source.targetDate } : {}),
    }
    const link = await findLink(ctx.tenantId, 'initiative', source.id)
    let initiativeId: string
    if (!link) {
      const created = await initiatives.create(ctx.organizationId, body)
      if (created.error) {
        ctx.report.record('initiatives', source.id, 'failed', created.error.message)
        continue
      }
      initiativeId = created.data.id
      await createLink(ctx.tenantId, 'initiative', source.id, initiativeId)
      ctx.report.record('initiatives', source.id, 'created')
    } else {
      initiativeId = link.entityId
      const current = await prisma.initiative.findFirst({
        where: { tenantId: ctx.tenantId, id: initiativeId },
        select: { updatedAt: true },
      })
      if (!current) {
        ctx.report.record('initiatives', source.id, 'failed', 'The imported Initiative no longer exists.')
        continue
      }
      if (current.updatedAt > link.importedAt) {
        ctx.report.record('initiatives', source.id, 'conflict', 'Edited in 876 since the import.')
      } else {
        const updated = await initiatives.update(ctx.organizationId, initiativeId, body)
        if (updated.error) {
          ctx.report.record('initiatives', source.id, 'failed', updated.error.message)
          continue
        }
        const fresh = await prisma.initiative.findFirst({
          where: { tenantId: ctx.tenantId, id: initiativeId },
          select: { updatedAt: true },
        })
        await touchLink(link.id, fresh?.updatedAt ?? toDbUnixSeconds(nowUnixSeconds()))
        ctx.report.record('initiatives', source.id, 'updated')
      }
    }
    for (const linearProjectId of source.projectIds) {
      const sourceId = `${source.id}:${linearProjectId}`
      if (await findLink(ctx.tenantId, 'initiative-project', sourceId)) {
        ctx.report.record('initiativeProjects', sourceId, 'skipped', 'Already attached.')
        continue
      }
      const project = await projectForLinearId(ctx, linearProjectId)
      if (!project) {
        ctx.report.record('initiativeProjects', sourceId, 'failed', `No Project matches Linear project '${linearProjectId}'.`)
        continue
      }
      const attached = await initiatives.attachProject(ctx.organizationId, initiativeId, { projectId: project.id })
      if (attached.error && attached.error.code !== 'projects/initiative-project-already-attached') {
        ctx.report.record('initiativeProjects', sourceId, 'failed', attached.error.message)
        continue
      }
      await createLink(ctx.tenantId, 'initiative-project', sourceId, project.id)
      ctx.report.record('initiativeProjects', sourceId, attached.error ? 'skipped' : 'created', attached.error ? 'Already attached.' : undefined)
    }
  }
}

/** Project milestones become Goals; their Issues are linked to the Goal. */
async function importMilestones(ctx: Pass2Context): Promise<void> {
  for (const source of ctx.refs.milestones) {
    if (!source.projectId) {
      ctx.report.record('milestones', source.id, 'unsupported', 'The milestone has no Linear project.')
      continue
    }
    const project = await projectForLinearId(ctx, source.projectId)
    if (!project) {
      ctx.report.record('milestones', source.id, 'failed', `No Project matches Linear project '${source.projectId}'.`)
      continue
    }
    const link = await findLink(ctx.tenantId, 'milestone', source.id)
    let goalId: string
    let outcome: 'created' | 'updated' | 'skipped' = 'skipped'
    let reason: string | undefined
    if (!link) {
      const adopted = await prisma.goal.findFirst({
        where: { tenantId: ctx.tenantId, projectId: project.id, deletedAt: null, name: { equals: source.name.slice(0, 100), mode: 'insensitive' } },
        select: { id: true },
      })
      if (adopted) {
        goalId = adopted.id
        reason = 'Adopted the existing Goal with the same name.'
      } else {
        const created = await workStructure.findOrCreateGoalByName(ctx.organizationId, project.id, source.name)
        if (created.error) {
          ctx.report.record('milestones', source.id, 'failed', created.error.message)
          continue
        }
        goalId = created.data.id
        outcome = 'created'
        if (source.description || source.targetDate)
          await workStructure.updateGoal(ctx.organizationId, goalId, {
            ...(source.description ? { description: source.description } : {}),
            ...(source.targetDate ? { targetDate: source.targetDate } : {}),
          })
      }
      const fresh = await prisma.goal.findFirst({ where: { id: goalId }, select: { updatedAt: true } })
      await createLink(ctx.tenantId, 'milestone', source.id, goalId, fresh?.updatedAt)
    } else {
      goalId = link.entityId
      const current = await prisma.goal.findFirst({
        where: { tenantId: ctx.tenantId, id: goalId, deletedAt: null },
        select: { updatedAt: true },
      })
      if (!current) {
        ctx.report.record('milestones', source.id, 'failed', 'The imported Goal no longer exists.')
        continue
      }
      if (current.updatedAt > link.importedAt) {
        ctx.report.record('milestones', source.id, 'conflict', 'Edited in 876 since the import.')
        continue
      }
      const updated = await workStructure.updateGoal(ctx.organizationId, goalId, {
        name: source.name.slice(0, 100),
        ...(source.description ? { description: source.description } : {}),
        ...(source.targetDate ? { targetDate: source.targetDate } : {}),
      })
      if (updated.error) {
        ctx.report.record('milestones', source.id, 'failed', updated.error.message)
        continue
      }
      const fresh = await prisma.goal.findFirst({ where: { id: goalId }, select: { updatedAt: true } })
      if (fresh) await touchLink(link.id, fresh.updatedAt)
      outcome = 'updated'
    }
    let linked = 0
    for (const item of ctx.items.filter((entry) => entry.linear.milestoneId === source.id)) {
      const issue = await issues.retrieveIssueForIntegration(ctx.tenantId, item.issueId)
      if (!issue || issue.goalId === goalId || issue.goalId) continue
      const result = await issues.update(ctx.organizationId, item.issueId, { goalId })
      if (!result.error) linked += 1
    }
    ctx.report.record('milestones', source.id, outcome, [reason, linked ? `Linked ${linked} Issue(s).` : null].filter(Boolean).join(' ') || undefined)
  }
}

function personFor(ctx: Pass2Context, linearId: string | null): LinearPerson | null {
  return linearId ? (ctx.people.find((person) => person.linearId === linearId) ?? null) : null
}

/**
 * Comments keep the original author and time as attribution metadata. They
 * are never authored by a 876 user, matched or not.
 */
async function importComments(ctx: Pass2Context): Promise<void> {
  for (const item of ctx.items) {
    for (const comment of item.linear.comments ?? []) {
      if (await findLink(ctx.tenantId, 'comment', comment.id)) {
        ctx.report.record('comments', comment.id, 'skipped', 'Already imported.')
        continue
      }
      const person = personFor(ctx, comment.authorId)
      const createdAt = comment.createdAt ? toDbUnixSeconds(comment.createdAt) : toDbUnixSeconds(nowUnixSeconds())
      try {
        await comments.createImportedAttributedComment({
          tenantId: ctx.tenantId,
          issueId: item.issueId,
          commentId: generateId('comment'),
          body: comment.body,
          createdAt,
          attribution: {
            provider: PROVIDER,
            sourceId: comment.id,
            authorName: comment.authorName,
            authorEmail: comment.authorEmail,
            matchedUserId: person?.userId ?? null,
            originalCreatedAt: comment.createdAt,
          },
          link: { id: generateId('externalImportLink'), provider: PROVIDER, kind: 'comment', externalId: comment.id },
        })
        ctx.report.record('comments', comment.id, 'created')
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') ctx.report.record('comments', comment.id, 'skipped', 'Already imported.')
        else ctx.report.record('comments', comment.id, 'failed', 'The comment could not be written.')
      }
    }
  }
}

/** Bytes go through Storage; on failure the original URL is kept as a comment and reported. */
async function importAttachments(ctx: Pass2Context): Promise<void> {
  for (const item of ctx.items) {
    for (const attachment of item.linear.attachments ?? []) {
      if (await findLink(ctx.tenantId, 'attachment', attachment.id)) {
        ctx.report.record('attachments', attachment.id, 'skipped', 'Already imported.')
        continue
      }
      const copied = await copyLinearAttachment({
        organizationId: ctx.organizationId,
        issueId: item.issueId,
        attachment,
        fetchImpl: ctx.fetchImpl,
      })
      if (copied.ok) {
        await createLink(ctx.tenantId, 'attachment', attachment.id, copied.fileId)
        ctx.report.record('attachments', attachment.id, 'created')
        continue
      }
      const note = `Linear attachment${attachment.title ? ` "${attachment.title}"` : ''}: ${attachment.url}`
      const commentId = generateId('comment')
      try {
        await comments.createImportedAttributedComment({
          tenantId: ctx.tenantId,
          issueId: item.issueId,
          commentId,
          body: note,
          createdAt: toDbUnixSeconds(nowUnixSeconds()),
          attribution: { provider: PROVIDER, sourceId: attachment.id, authorName: null, authorEmail: null, matchedUserId: null, originalCreatedAt: null },
          link: { id: generateId('externalImportLink'), provider: PROVIDER, kind: 'attachment', externalId: attachment.id },
        })
        ctx.report.record('attachments', attachment.id, 'failed', `${copied.reason} The original URL was kept in a comment.`)
      } catch {
        ctx.report.record('attachments', attachment.id, 'failed', `${copied.reason} The original URL could not be kept.`)
      }
    }
  }
}

/** Second pass for entities that need every Issue to exist first. */
export async function runLinearPass2(ctx: Pass2Context): Promise<void> {
  await importProjectTeams(ctx)
  await importInitiatives(ctx)
  await importMilestones(ctx)
  await importComments(ctx)
  await importAttachments(ctx)
}
