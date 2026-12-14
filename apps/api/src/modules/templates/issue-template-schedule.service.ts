import type { IssueTemplateScheduleInput } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { resolveModuleEntitlements } from '../../platform/module-entitlements.js'
import {
  loadCoreTeamPeople,
  teamPrincipal,
} from '../../platform/team-identity.js'
import { effectiveModules } from '../module-state/index.js'
import {
  evaluateProjectAccess,
  isOrganizationAdminRole,
} from '../software/project-access.js'
import { createIssueFromTemplate } from './issue-templates.service.js'
import { issueTemplateDefinitionSchema } from './templates.schemas.js'

const scheduleDb = prisma.issueTemplateSchedule
const DAY = 86_400
const RETRY_DELAY = 300
const MAX_LOOKAHEAD = 366 * DAY
export const nowSeconds = () => Math.floor(Date.now() / 1000)
export const validStart = (first: number, now: number) =>
  first > now && first <= now + MAX_LOOKAHEAD

export function nextOccurrence(
  due: number,
  now: number,
  interval: string
): number {
  const step = interval === 'weekly' ? 7 * DAY : DAY
  return due + (Math.floor((Math.max(now, due) - due) / step) + 1) * step
}

type Row = Awaited<ReturnType<typeof scheduleDb.findMany>>[number]
type Scope = { tenantId: string; projectId: string; templateId: string }
type Suspension = 'access-revoked' | 'template-unavailable' | 'issue-rejected'

function serialize(row: Row) {
  return {
    id: row.id,
    templateId: row.templateId,
    templateVersion: row.templateVersion,
    projectId: row.projectId,
    title: row.title,
    interval: row.interval,
    nextRunAt: Number(row.nextRunAt),
    status: row.status,
    lastRunAt: row.lastRunAt === null ? null : Number(row.lastRunAt),
    lastIssueId: row.lastIssueId,
    suspendedReason: row.suspendedReason,
  }
}

async function templateDefinition(scope: Scope, version?: number) {
  const template = await prisma.projectTemplate.findFirst({
    where: {
      tenantId: scope.tenantId,
      id: scope.templateId,
      kind: 'issue',
      teamId: null,
      deletedAt: null,
    },
    select: { currentVersion: true },
  })
  if (!template) return null
  const pinned = version ?? template.currentVersion
  const snapshot = await prisma.projectTemplateVersion.findFirst({
    where: {
      tenantId: scope.tenantId,
      templateId: scope.templateId,
      version: pinned,
    },
    select: { definition: true },
  })
  const result = issueTemplateDefinitionSchema.safeParse(snapshot?.definition)
  if (!result.success) return null
  // The root always goes to the selected Project. Reject child defaults that
  // would escape that Project or create a child in shared organization scope.
  if (
    result.data.subIssues?.some(
      ({ defaults }) =>
        defaults?.projectId !== undefined &&
        defaults.projectId !== scope.projectId
    )
  )
    return null
  if ((result.data.defaults.titlePrefix?.length ?? 0) >= 299) return null
  return { version: pinned, titlePrefix: result.data.defaults.titlePrefix }
}

export async function listSchedules(scope: Scope, userId: string) {
  return (
    await scheduleDb.findMany({
      where: { ...scope, createdByUserId: userId },
      orderBy: [{ nextRunAt: 'asc' }, { id: 'asc' }],
      take: 50,
    })
  ).map(serialize)
}

export async function addSchedule(
  scope: Scope,
  userId: string,
  input: IssueTemplateScheduleInput
) {
  const definition = await templateDefinition(scope)
  if (!definition) return 'template-unavailable' as const
  if (
    definition.titlePrefix &&
    definition.titlePrefix.length + 1 + input.title.length > 300
  )
    return 'invalid-title' as const
  return serialize(
    await scheduleDb.create({
      data: {
        ...scope,
        createdByUserId: userId,
        id: generateId('issueTemplateSchedule'),
        title: input.title,
        interval: input.interval,
        templateVersion: definition.version,
        nextRunAt: BigInt(input.firstRunAt),
      },
    })
  )
}

export async function pauseSchedule(scope: Scope, id: string, userId: string) {
  const changed = await scheduleDb.updateMany({
    where: { ...scope, id, createdByUserId: userId },
    data: { status: 'paused', suspendedReason: null },
  })
  return changed.count === 1
}

class OccurrenceAlreadyHandled extends Error {}

async function processSchedule(
  row: Row & {
    project: {
      tenant: { organizationId: string }
      visibility: string
      archivedAt: bigint | null
    }
  },
  now: number
): Promise<'created' | 'suspended' | 'skipped' | 'retried'> {
  const where = {
    id: row.id,
    tenantId: row.tenantId,
    status: 'active',
    nextRunAt: row.nextRunAt,
  }
  async function suspend(reason: Suspension) {
    const updated = await scheduleDb.updateMany({
      where,
      data: { status: 'paused', suspendedReason: reason },
    })
    return updated.count ? ('suspended' as const) : ('skipped' as const)
  }
  try {
    if (row.project.archivedAt !== null) return await suspend('access-revoked')
    const organizationId = row.project.tenant.organizationId
    const [directory, entitled] = await Promise.all([
      loadCoreTeamPeople(organizationId),
      resolveModuleEntitlements(organizationId),
    ])
    if (entitled === null) throw new Error('Entitlements unavailable')
    const effective = await effectiveModules(organizationId, entitled)
    if (effective.error) throw new Error('Module state unavailable')
    const people = directory.filter(
      (person) => person.userId === row.createdByUserId
    )
    const person = people.length === 1 ? people[0] : undefined
    if (
      !person ||
      person.status !== 'active' ||
      !person.projectsAccess ||
      !person.permissions.includes('issues.create') ||
      !effective.data.includes('projects') ||
      !effective.data.includes('issues')
    )
      return await suspend('access-revoked')
    const access = await evaluateProjectAccess(
      {
        id: row.projectId,
        tenantId: row.tenantId,
        visibility: row.project.visibility,
      },
      {
        kind: 'person',
        userId: person.userId,
        organizationId,
        executionId: null,
        delegatedProjectId: null,
        membershipId: person.membershipId,
        memberType: person.memberType,
        isAdmin:
          person.memberType === 'member' &&
          isOrganizationAdminRole(person.organizationRole),
        teamPrincipal: teamPrincipal(row.tenantId, person),
      },
      'write'
    )
    if (!access.allowed) return await suspend('access-revoked')
    const definition = await templateDefinition(row, row.templateVersion)
    if (!definition) return await suspend('template-unavailable')

    const result = await createIssueFromTemplate(
      organizationId,
      row.templateId,
      {
        title: row.title,
        projectId: row.projectId,
        creatorUserId: person.userId,
      },
      {
        actor: { type: 'user', id: person.userId },
        organizationId,
        permissions: person.permissions,
        membershipId: person.membershipId,
        createSource: 'integration',
        autoAssignAgentWork: false,
        inCreateTransaction: async (tx, issue) => {
          const updated =
            await tx.transactionClient.issueTemplateSchedule.updateMany({
              where,
              data: {
                nextRunAt: BigInt(
                  nextOccurrence(Number(row.nextRunAt), now, row.interval)
                ),
                retryAfter: 0n,
                lastRunAt: BigInt(now),
                lastIssueId: issue.id,
              },
            })
          // Concurrent workers, or a pause, must roll the Issue and all children back.
          if (updated.count !== 1) throw new OccurrenceAlreadyHandled()
        },
      },
      row.templateVersion
    )
    if (result.error?.code === 'projects/identity-unavailable')
      throw new Error('Identity unavailable')
    return result.error ? await suspend('issue-rejected') : 'created'
  } catch (error) {
    if (error instanceof OccurrenceAlreadyHandled) return 'skipped'
    // Transient failures don't replay after a successful commit: the CAS uses the old due time.
    const updated = await scheduleDb.updateMany({
      where,
      data: { retryAfter: BigInt(now + RETRY_DELAY) },
    })
    return updated.count ? 'retried' : 'skipped'
  }
}

export async function drainIssueTemplateSchedules(
  limit: number,
  now = nowSeconds()
) {
  const rows = await scheduleDb.findMany({
    where: {
      status: 'active',
      nextRunAt: { lte: BigInt(now) },
      retryAfter: { lte: BigInt(now) },
    },
    include: {
      project: {
        select: {
          archivedAt: true,
          visibility: true,
          tenant: { select: { organizationId: true } },
        },
      },
    },
    orderBy: [{ nextRunAt: 'asc' }, { id: 'asc' }],
    take: Math.max(1, Math.min(limit, 10)),
  })
  const result = { created: 0, suspended: 0, skipped: 0, retried: 0 }
  for (const row of rows) result[await processSchedule(row, now)]++
  return result
}
