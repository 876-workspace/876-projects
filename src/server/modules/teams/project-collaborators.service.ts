import { prisma } from './teams.repository.js'
import { TeamOperationError } from './teams.service.js'
import type { HumanPrincipal } from '@876/projects/teams'
import type { CoreTeamPerson } from '../../platform/team-identity.js'
import { generateId } from '../../platform/ids.js'
import {
  recordProjectEvents,
  diffProjectEvents,
} from '../projects/project-activity.js'
import { applyProjectLead } from '../projects/project-lead.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

function fail(
  code: ConstructorParameters<typeof TeamOperationError>[0]
): never {
  throw new TeamOperationError(code)
}
function serialize(row: {
  id: string
  tenantId: string
  projectId: string
  membershipId: string
  role: string
  createdAt: bigint
}) {
  return {
    object: 'projects.project-collaborator' as const,
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    membershipId: row.membershipId,
    role: row.role,
    createdAt: Number(row.createdAt),
  }
}
async function project(tenantId: string, projectId: string) {
  const row = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: {
      id: true,
      tenantId: true,
      leadMembershipId: true,
      leadUserId: true,
      status: true,
      health: true,
      startDate: true,
      targetDate: true,
      startDatePrecision: true,
      targetDatePrecision: true,
      archivedAt: true,
    },
  })
  if (!row) fail('projects/project-not-found')
  return row
}
function canManage(principal: HumanPrincipal) {
  return (
    principal.activeMembership &&
    principal.activeAppAssignment &&
    principal.permissions.includes('projects.edit')
  )
}
type Target = Awaited<ReturnType<typeof project>>
async function changeLead(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  principal: HumanPrincipal,
  target: Target,
  lead: { userId: string; membershipId: string }
) {
  if (target.leadMembershipId === lead.membershipId) return
  const createdAt = toDbUnixSeconds(nowUnixSeconds())
  await applyProjectLead(tx, {
    tenantId: principal.tenantId,
    projectId: target.id,
    lead,
    createdAt,
  })
  await tx.project.update({
    where: { id: target.id },
    data: { revision: { increment: 1 }, updatedAt: createdAt },
  })
  await recordProjectEvents(tx, {
    tenantId: principal.tenantId,
    projectId: target.id,
    actor: { type: 'user', id: principal.membershipId },
    createdAt,
    events: diffProjectEvents(target, {
      ...target,
      leadUserId: lead.userId,
      leadMembershipId: lead.membershipId,
    }).map((event) => ({
      ...event,
      metadata: { ...event.metadata, actorIdKind: 'membership' },
    })),
  })
}
export async function list(principal: HumanPrincipal, projectId: string) {
  const target = await project(principal.tenantId, projectId)
  const rows = await prisma.projectCollaborator.findMany({
    where: { tenantId: principal.tenantId, projectId: target.id },
    orderBy: [{ createdAt: 'asc' }, { membershipId: 'asc' }],
  })
  return rows.map(serialize)
}
export async function add(
  principal: HumanPrincipal,
  projectId: string,
  membershipId: string,
  role: string,
  people: readonly CoreTeamPerson[]
) {
  if (!canManage(principal)) fail('projects/forbidden')
  const target = await project(principal.tenantId, projectId)
  const person = people.find((row) => row.membershipId === membershipId)
  if (!person || person.status !== 'active' || !person.projectsAccess)
    fail('projects/forbidden')
  const now = toDbUnixSeconds(nowUnixSeconds())
  const nextRole = target.leadMembershipId === membershipId ? 'lead' : role
  return prisma.$transaction(async (tx) => {
    if (role === 'lead') {
      await changeLead(tx, principal, target, {
        userId: person.userId,
        membershipId,
      })
    }
    const row = await tx.projectCollaborator.upsert({
      where: { projectId_membershipId: { projectId: target.id, membershipId } },
      create: {
        id: generateId('projectCollaborator'),
        tenantId: principal.tenantId,
        projectId: target.id,
        membershipId,
        role: nextRole,
        createdAt: now,
      },
      update: { role: role === 'lead' ? 'lead' : nextRole },
    })
    return serialize(row)
  })
}
export async function updateRole(
  principal: HumanPrincipal,
  projectId: string,
  membershipId: string,
  role: string,
  people: readonly CoreTeamPerson[]
) {
  if (!canManage(principal)) fail('projects/forbidden')
  const target = await project(principal.tenantId, projectId)
  if (target.leadMembershipId === membershipId && role !== 'lead')
    fail('projects/project-lead-collaborator-required')
  const person = people.find((row) => row.membershipId === membershipId)
  if (role === 'lead' && (!person || person.status !== 'active'))
    fail('projects/forbidden')
  const existing = await prisma.projectCollaborator.findUnique({
    where: { projectId_membershipId: { projectId: target.id, membershipId } },
  })
  if (!existing) fail('projects/project-collaborator-not-found')
  return prisma.$transaction(async (tx) => {
    if (role === 'lead') {
      await changeLead(tx, principal, target, {
        userId: person!.userId,
        membershipId,
      })
    }
    return serialize(
      await tx.projectCollaborator.update({
        where: { id: existing.id },
        data: { role },
      })
    )
  })
}
export async function remove(
  principal: HumanPrincipal,
  projectId: string,
  membershipId: string
) {
  if (!canManage(principal)) fail('projects/forbidden')
  const target = await project(principal.tenantId, projectId)
  if (target.leadMembershipId === membershipId)
    fail('projects/project-lead-collaborator-required')
  const existing = await prisma.projectCollaborator.findUnique({
    where: { projectId_membershipId: { projectId: target.id, membershipId } },
  })
  if (!existing) fail('projects/project-collaborator-not-found')
  await prisma.projectCollaborator.delete({ where: { id: existing.id } })
  return {
    object: 'projects.project-collaborator' as const,
    id: existing.id,
    deleted: true as const,
  }
}
