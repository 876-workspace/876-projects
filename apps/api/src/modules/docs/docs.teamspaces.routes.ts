import { Router, type Request, type Response, type NextFunction } from 'express'
import {
  Prisma,
  type DocsTeamspace as DocsTeamspaceRow,
} from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  requireInternalKeyOrSession,
  getSessionPrincipal,
} from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  resolveTeamFlags,
  loadCoreTeamPeople,
} from '../../platform/team-identity.js'
import * as tenants from '../tenants/index.js'
import { resolveTeamEntitlements } from '../teams/team-entitlements.js'
import type { TeamEntitlementResolver } from '@876/projects/providers'
import {
  createDocsTeamspaceSchema,
  updateDocsTeamspaceSchema,
  docsTeamspaceSchema,
  canDiscoverDocsTeamspace,
} from '@876/projects/teamspaces'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { readCoreGroupSnapshot } from '../../platform/core-groups.js'
import { applyDocsTeamspaceMembershipSnapshot } from './docs.teamspace-membership-sync.js'

const stamp = () => toDbUnixSeconds(nowUnixSeconds())
const router = Router({ mergeParams: true })
type Person = Awaited<ReturnType<typeof loadCoreTeamPeople>>[number]
type Context = {
  tenantId: string
  organizationId: string
  actor: Person
  people: Person[]
}
const contextKey = 'docsTeamspaceContext'
const ctx = (res: Response) =>
  (res.locals as Record<string, unknown>)[contextKey] as Context

router.use(
  requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.view',
  })
)
router.use(async (req, res, next) => {
  try {
    const organizationId = req.params.organizationId as string
    const flags = await resolveTeamFlags(organizationId)
    if (!flags.has('projects_teamspaces'))
      return sendProjectsError(res, 'projects/not-found')
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
    const people = await loadCoreTeamPeople(organizationId)
    const session = getSessionPrincipal(res)
    const candidates = session
      ? people.filter((p) => p.userId === session.userId)
      : people.filter(
          (p) => p.membershipId === req.header('x-actor-membership-id')
        )
    if (candidates.length !== 1 || !candidates[0].projectsAccess)
      return sendProjectsError(res, 'projects/forbidden')
    ;(res.locals as Record<string, unknown>)[contextKey] = {
      tenantId: tenant.id,
      organizationId,
      actor: candidates[0],
      people,
    } satisfies Context
    next()
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return sendProjectsError(res, 'projects/identity-unavailable')
    next(error)
  }
})
function endpoint(fn: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req, res)
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return sendProjectsError(res, 'projects/team-key-taken')
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      next(error)
    }
  }
}
function serialize(row: DocsTeamspaceRow) {
  return docsTeamspaceSchema.parse({
    object: 'projects.docs-teamspace',
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    slug: row.slug,
    description: row.description,
    icon: row.icon,
    accessMode: row.accessMode,
    allowGuests: row.allowGuests,
    status: row.status,
    isDefault: row.isDefault,
    createdByMembershipId: row.createdByMembershipId,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    archivedAt: row.archivedAt === null ? null : Number(row.archivedAt),
  })
}
function eligible(person: Person, allowGuests: boolean) {
  return (
    person.status === 'active' &&
    person.projectsAccess &&
    (person.memberType === 'member' ||
      (allowGuests && person.memberType === 'guest'))
  )
}
function canDiscover(
  actor: Person,
  teamspace: { tenantId: string; accessMode: string; allowGuests: boolean },
  isMember: boolean
) {
  return canDiscoverDocsTeamspace(
    {
      tenantId: teamspace.tenantId,
      membershipId: actor.membershipId,
      memberType: actor.memberType,
      activeMembership: actor.status === 'active',
      activeAppAssignment: actor.projectsAccess,
    },
    teamspace as Parameters<typeof canDiscoverDocsTeamspace>[1],
    isMember
  )
}
async function synchronizeDefault(
  tenantId: string,
  teamspaceId: string,
  people: Person[],
  enabled: boolean
) {
  const where = {
    teamspaceMembership: { tenantId, teamspaceId },
    sourceType: 'org_default',
    sourceId: 'default',
  }
  const now = stamp()
  if (!enabled) {
    await prisma.docsTeamspaceMembershipSource.deleteMany({ where })
    await prisma.docsTeamspaceMembership.deleteMany({
      where: { tenantId, teamspaceId, sources: { none: {} } },
    })
    return
  }
  for (const person of people.filter(
    (p) => p.memberType === 'member' && eligible(p, false)
  )) {
    const membership = await prisma.docsTeamspaceMembership.upsert({
      where: {
        teamspaceId_membershipId: {
          teamspaceId,
          membershipId: person.membershipId,
        },
      },
      create: {
        id: generateId('docsTeamspaceMembership'),
        tenantId,
        teamspaceId,
        membershipId: person.membershipId,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      update: { status: 'active', updatedAt: now },
    })
    await prisma.docsTeamspaceMembershipSource.upsert({
      where: {
        membershipId_sourceType_sourceId: {
          membershipId: membership.id,
          sourceType: 'org_default',
          sourceId: 'default',
        },
      },
      create: {
        id: generateId('docsTeamspaceMembershipSource'),
        tenantId: membership.tenantId,
        membershipId: membership.id,
        sourceType: 'org_default',
        sourceId: 'default',
        createdAt: now,
      },
      update: {},
    })
  }
}
router.get(
  '/',
  endpoint(async (_req, res) => {
    const { tenantId, actor } = ctx(res)
    const rows = await prisma.docsTeamspace.findMany({
      where: { tenantId, status: 'active' },
      include: {
        memberships: {
          where: { membershipId: actor.membershipId, status: 'active' },
        },
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    })
    const data = rows
      .filter(
        (r) =>
          actor.permissions.includes('docs.maintain') ||
          canDiscover(actor, r, r.memberships.length > 0)
      )
      .map(serialize)
    res.json({
      data: {
        object: 'list',
        data,
        has_more: false,
        total_count: data.length,
        url: '/docs/teamspaces',
      },
      error: null,
    })
  })
)
router.post(
  '/',
  endpoint(async (req, res) => {
    const input = createDocsTeamspaceSchema.parse(req.body)
    const { tenantId, organizationId, actor, people } = ctx(res)
    if (actor.memberType === 'unknown')
      return sendProjectsError(res, 'projects/team-membership-type-unavailable')
    if (input.accessMode === 'private') {
      const ent = await resolveTeamEntitlements(organizationId)
      if (!ent)
        return sendProjectsError(
          res,
          'projects/docs-teamspace-entitlements-unavailable'
        )
      if (!ent.privateTeamspaces)
        return sendProjectsError(
          res,
          'projects/docs-teamspace-private-not-entitled'
        )
    }
    const now = stamp()
    const oldDefaults = input.isDefault
      ? await prisma.docsTeamspace.findMany({
          where: { tenantId, isDefault: true },
          select: { id: true },
        })
      : []
    const row = await prisma.$transaction(async (tx) => {
      if (input.isDefault)
        await tx.docsTeamspace.updateMany({
          where: { tenantId, isDefault: true },
          data: { isDefault: false, updatedAt: now },
        })
      const created = await tx.docsTeamspace.create({
        data: {
          id: generateId('docsTeamspace'),
          tenantId,
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          icon: input.icon ?? null,
          accessMode: input.accessMode,
          allowGuests: input.allowGuests,
          status: 'active',
          isDefault: input.isDefault,
          createdByMembershipId: actor.membershipId,
          createdAt: now,
          updatedAt: now,
        },
      })
      await tx.docsTeamspaceMembership.create({
        data: {
          id: generateId('docsTeamspaceMembership'),
          tenantId,
          teamspaceId: created.id,
          membershipId: actor.membershipId,
          status: 'active',
          createdAt: now,
          updatedAt: now,
          sources: {
            create: {
              id: generateId('docsTeamspaceMembershipSource'),
              sourceType: 'direct',
              sourceId: 'creator',
              createdAt: now,
            },
          },
        },
      })
      return created
    })
    for (const old of oldDefaults)
      await synchronizeDefault(tenantId, old.id, people, false)
    if (row.isDefault) await synchronizeDefault(tenantId, row.id, people, true)
    sendProjectsResult(res, serialize(row), 201)
  })
)
router.get(
  '/:teamspaceId',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    const row = await prisma.docsTeamspace.findFirst({
      where: { id: String(req.params.teamspaceId), tenantId, status: 'active' },
      include: {
        memberships: {
          where: { membershipId: actor.membershipId, status: 'active' },
        },
      },
    })
    if (
      !row ||
      (!actor.permissions.includes('docs.maintain') &&
        !canDiscover(actor, row, row.memberships.length > 0))
    )
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    sendProjectsResult(res, serialize(row))
  })
)
router.patch(
  '/:teamspaceId',
  endpoint(async (req, res) => {
    const input = updateDocsTeamspaceSchema.parse(req.body)
    const { tenantId, organizationId, actor, people } = ctx(res)
    const prior = await prisma.docsTeamspace.findFirst({
      where: { id: String(req.params.teamspaceId), tenantId, status: 'active' },
      include: {
        memberships: {
          where: { membershipId: actor.membershipId, status: 'active' },
        },
      },
    })
    if (
      !prior ||
      (!prior.memberships.length &&
        !actor.permissions.includes('docs.maintain'))
    )
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    if (input.accessMode === 'private') {
      const ent = await resolveTeamEntitlements(organizationId)
      if (!ent)
        return sendProjectsError(
          res,
          'projects/docs-teamspace-entitlements-unavailable'
        )
      if (!ent.privateTeamspaces)
        return sendProjectsError(
          res,
          'projects/docs-teamspace-private-not-entitled'
        )
    }
    const oldDefaults = input.isDefault
      ? await prisma.docsTeamspace.findMany({
          where: { tenantId, isDefault: true, id: { not: prior.id } },
          select: { id: true },
        })
      : []
    const data: Prisma.DocsTeamspaceUncheckedUpdateInput = {
      ...input,
      updatedAt: stamp(),
    }
    const row = await prisma.$transaction(async (tx) => {
      if (input.isDefault)
        await tx.docsTeamspace.updateMany({
          where: { tenantId, isDefault: true, id: { not: prior.id } },
          data: { isDefault: false, updatedAt: stamp() },
        })
      return tx.docsTeamspace.update({ where: { id: prior.id }, data })
    })
    for (const old of oldDefaults)
      await synchronizeDefault(tenantId, old.id, people, false)
    if (input.isDefault !== undefined || input.allowGuests !== undefined)
      await synchronizeDefault(tenantId, row.id, people, row.isDefault)
    sendProjectsResult(res, serialize(row))
  })
)
router.post(
  '/:teamspaceId/archive',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await prisma.docsTeamspace.updateMany({
      where: { id: String(req.params.teamspaceId), tenantId, status: 'active' },
      data: {
        status: 'archived',
        isDefault: false,
        archivedAt: stamp(),
        updatedAt: stamp(),
      },
    })
    if (!row.count)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    sendProjectsResult(res, {
      id: String(req.params.teamspaceId),
      status: 'archived',
    })
  })
)
router.get(
  '/:teamspaceId/pages',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const links = await prisma.docsPageTeamspace.findMany({
      where: { tenantId, teamspaceId: row.id },
      orderBy: { createdAt: 'asc' },
      select: { pageId: true },
    })
    sendProjectsResult(
      res,
      links.map((link) => ({ pageId: link.pageId }))
    )
  })
)
router.post(
  '/:teamspaceId/pages',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const teamspace = await requireTeamspace(
      tenantId,
      String(req.params.teamspaceId)
    )
    if (!teamspace)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const pageId =
      typeof req.body?.pageId === 'string' ? req.body.pageId.trim() : ''
    if (!pageId) return sendProjectsError(res, 'projects/invalid-request')
    const page = await prisma.docsPage.findFirst({
      where: { tenantId, id: pageId, lifecycle: 'active', archivedAt: null },
      select: { id: true },
    })
    if (!page) return sendProjectsError(res, 'projects/docs-page-not-found')
    await prisma.docsPageTeamspace.upsert({
      where: { pageId_teamspaceId: { pageId, teamspaceId: teamspace.id } },
      create: {
        tenantId,
        pageId,
        teamspaceId: teamspace.id,
        createdAt: stamp(),
      },
      update: {},
    })
    sendProjectsResult(res, { pageId }, 201)
  })
)
router.delete(
  '/:teamspaceId/pages/:pageId',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const result = await prisma.docsPageTeamspace.deleteMany({
      where: {
        tenantId,
        teamspaceId: row.id,
        pageId: String(req.params.pageId),
      },
    })
    if (!result.count)
      return sendProjectsError(res, 'projects/docs-page-not-found')
    sendProjectsResult(res, {
      pageId: String(req.params.pageId),
      removed: true,
    })
  })
)
router.get(
  '/:teamspaceId/members',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    const teamspace = await prisma.docsTeamspace.findFirst({
      where: { id: String(req.params.teamspaceId), tenantId, status: 'active' },
      include: {
        memberships: {
          where: { membershipId: actor.membershipId, status: 'active' },
        },
      },
    })
    if (
      !teamspace ||
      (!teamspace.memberships.length &&
        !actor.permissions.includes('docs.maintain'))
    )
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const rows = await prisma.docsTeamspaceMembership.findMany({
      where: { tenantId, teamspaceId: teamspace.id, status: 'active' },
      include: { sources: true },
    })
    sendProjectsResult(
      res,
      rows.map((m) => ({
        membershipId: m.membershipId,
        status: m.status,
        sources: m.sources.map((s) => ({
          sourceType: s.sourceType,
          sourceId: s.sourceId ?? '',
        })),
      }))
    )
  })
)
router.post(
  '/:teamspaceId/members',
  endpoint(async (req, res) => {
    const { tenantId, actor, people } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const membershipId =
      typeof req.body?.membershipId === 'string' ? req.body.membershipId : ''
    const person = people.find((p) => p.membershipId === membershipId)
    if (!person || person.status !== 'active' || !person.projectsAccess)
      return sendProjectsError(res, 'projects/forbidden')
    const row = await prisma.docsTeamspace.findFirst({
      where: { id: String(req.params.teamspaceId), tenantId, status: 'active' },
    })
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    if (person.memberType === 'guest' && !row.allowGuests)
      return sendProjectsError(res, 'projects/docs-teamspace-guest-ineligible')
    const now = stamp()
    const member = await prisma.docsTeamspaceMembership.upsert({
      where: {
        teamspaceId_membershipId: { teamspaceId: row.id, membershipId },
      },
      create: {
        id: generateId('docsTeamspaceMembership'),
        tenantId,
        teamspaceId: row.id,
        membershipId,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      update: { status: 'active', updatedAt: now },
    })
    await prisma.docsTeamspaceMembershipSource.upsert({
      where: {
        membershipId_sourceType_sourceId: {
          membershipId: member.id,
          sourceType: 'direct',
          sourceId: 'manual',
        },
      },
      create: {
        id: generateId('docsTeamspaceMembershipSource'),
        tenantId: member.tenantId,
        membershipId: member.id,
        sourceType: 'direct',
        sourceId: 'manual',
        createdAt: now,
      },
      update: {},
    })
    sendProjectsResult(res, { membershipId, status: 'active' })
  })
)
router.delete(
  '/:teamspaceId/members/:membershipId',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const member = await prisma.docsTeamspaceMembership.findFirst({
      where: {
        tenantId,
        teamspaceId: String(req.params.teamspaceId),
        membershipId: String(req.params.membershipId),
      },
    })
    if (!member)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    await prisma.docsTeamspaceMembershipSource.deleteMany({
      where: { membershipId: member.id, sourceType: 'direct' },
    })
    const remaining = await prisma.docsTeamspaceMembershipSource.count({
      where: { membershipId: member.id },
    })
    if (!remaining)
      await prisma.docsTeamspaceMembership.update({
        where: { id: member.id },
        data: { status: 'inactive', updatedAt: stamp() },
      })
    sendProjectsResult(res, {
      membershipId: String(req.params.membershipId),
      status: 'inactive',
    })
  })
)
async function requireTeamspace(tenantId: string, teamspaceId: string) {
  return prisma.docsTeamspace.findFirst({
    where: { id: teamspaceId, tenantId, status: 'active' },
  })
}
router.get(
  '/:teamspaceId/team-bindings',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const data = await prisma.docsTeamspaceTeamBinding.findMany({
      where: { tenantId, teamspaceId: row.id, status: 'active' },
      orderBy: { teamId: 'asc' },
    })
    sendProjectsResult(
      res,
      data.map((b) => ({
        id: b.id,
        teamId: b.teamId,
        status: b.status,
        lastSyncedAt: b.lastSyncedAt === null ? null : Number(b.lastSyncedAt),
        lastSyncStatus: b.lastSyncStatus,
        lastSyncError: b.lastSyncError,
        createdAt: Number(b.createdAt),
      }))
    )
  })
)
router.post(
  '/:teamspaceId/team-bindings',
  endpoint(async (req, res) => {
    const { tenantId, actor, people } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const teamId = typeof req.body?.teamId === 'string' ? req.body.teamId : ''
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const team = await prisma.team.findFirst({
      where: { id: teamId, tenantId, status: 'active' },
    })
    if (!team) return sendProjectsError(res, 'projects/team-not-found')
    const binding = await prisma.docsTeamspaceTeamBinding.create({
      data: {
        id: generateId('docsTeamspaceTeamBinding'),
        tenantId,
        teamspaceId: row.id,
        teamId,
        status: 'active',
        createdAt: stamp(),
      },
    })
    const members = await prisma.teamMembership.findMany({
      where: {
        tenantId,
        teamId,
        status: 'active',
        sources: { some: {} },
      },
      select: { membershipId: true },
    })
    const sync = await applyDocsTeamspaceMembershipSnapshot({
      tenantId,
      teamspaceId: row.id,
      sourceType: 'team_link',
      sourceId: teamId,
      membershipIds: members.map((m) => m.membershipId),
      allowGuests: row.allowGuests,
      people,
    })
    const updated = await prisma.docsTeamspaceTeamBinding.update({
      where: { id: binding.id },
      data: {
        lastSyncedAt: stamp(),
        lastSyncStatus: 'success',
        lastSyncError: null,
      },
    })
    sendProjectsResult(
      res,
      {
        id: updated.id,
        teamId,
        status: updated.status,
        lastSyncedAt: Number(updated.lastSyncedAt),
        lastSyncStatus: updated.lastSyncStatus,
        lastSyncError: updated.lastSyncError,
        sync,
      },
      201
    )
  })
)
router.post(
  '/:teamspaceId/team-bindings/:bindingId/sync',
  endpoint(async (req, res) => {
    const { tenantId, actor, people } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    const binding = await prisma.docsTeamspaceTeamBinding.findFirst({
      where: {
        id: String(req.params.bindingId),
        tenantId,
        teamspaceId: String(req.params.teamspaceId),
        status: 'active',
      },
    })
    if (!row || !binding)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const members = await prisma.teamMembership.findMany({
      where: {
        tenantId,
        teamId: binding.teamId,
        status: 'active',
        sources: { some: {} },
      },
      select: { membershipId: true },
    })
    const sync = await applyDocsTeamspaceMembershipSnapshot({
      tenantId,
      teamspaceId: row.id,
      sourceType: 'team_link',
      sourceId: binding.teamId,
      membershipIds: members.map((m) => m.membershipId),
      allowGuests: row.allowGuests,
      people,
    })
    const updated = await prisma.docsTeamspaceTeamBinding.update({
      where: { id: binding.id },
      data: {
        lastSyncedAt: stamp(),
        lastSyncStatus: 'success',
        lastSyncError: null,
      },
    })
    sendProjectsResult(res, {
      id: updated.id,
      teamId: updated.teamId,
      lastSyncedAt: Number(updated.lastSyncedAt),
      lastSyncStatus: updated.lastSyncStatus,
      lastSyncError: updated.lastSyncError,
      sync,
    })
  })
)
router.delete(
  '/:teamspaceId/team-bindings/:bindingId',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const binding = await prisma.docsTeamspaceTeamBinding.findFirst({
      where: {
        id: String(req.params.bindingId),
        tenantId,
        teamspaceId: String(req.params.teamspaceId),
      },
    })
    if (!binding)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const sync = await applyDocsTeamspaceMembershipSnapshot({
      tenantId,
      teamspaceId: binding.teamspaceId,
      sourceType: 'team_link',
      sourceId: binding.teamId,
      membershipIds: [],
      allowGuests: false,
      people: [],
    })
    await prisma.docsTeamspaceTeamBinding.delete({ where: { id: binding.id } })
    sendProjectsResult(res, { id: binding.id, removed: true, sync })
  })
)
router.get(
  '/:teamspaceId/group-bindings',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const data = await prisma.docsTeamspaceGroupBinding.findMany({
      where: { tenantId, teamspaceId: row.id, status: 'active' },
      orderBy: { orgGroupId: 'asc' },
    })
    sendProjectsResult(
      res,
      data.map((b) => ({
        id: b.id,
        groupId: b.orgGroupId,
        status: b.status,
        lastSyncedAt: b.lastSyncedAt === null ? null : Number(b.lastSyncedAt),
        lastSyncStatus: b.lastSyncStatus,
        lastSyncError: b.lastSyncError,
      }))
    )
  })
)
router.post(
  '/:teamspaceId/group-bindings',
  endpoint(async (req, res) => {
    const { tenantId, organizationId, actor, people } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const groupId =
      typeof req.body?.groupId === 'string' ? req.body.groupId : ''
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    if (!row) return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const snapshot = await readCoreGroupSnapshot(organizationId, groupId)
    const binding = await prisma.docsTeamspaceGroupBinding.create({
      data: {
        id: generateId('docsTeamspaceGroupBinding'),
        tenantId,
        teamspaceId: row.id,
        orgGroupId: groupId,
        syncMode: 'additive',
        status: 'active',
        createdAt: stamp(),
        updatedAt: stamp(),
      },
    })
    const sync = await applyDocsTeamspaceMembershipSnapshot({
      tenantId,
      teamspaceId: row.id,
      sourceType: 'org_group',
      sourceId: groupId,
      membershipIds: snapshot.membershipIds,
      allowGuests: row.allowGuests,
      people,
    })
    const updated = await prisma.docsTeamspaceGroupBinding.update({
      where: { id: binding.id },
      data: {
        lastSyncedAt: stamp(),
        lastSyncStatus: 'success',
        lastSyncError: null,
      },
    })
    sendProjectsResult(
      res,
      { id: updated.id, groupId, status: updated.status, sync },
      201
    )
  })
)
router.post(
  '/:teamspaceId/group-bindings/:bindingId/sync',
  endpoint(async (req, res) => {
    const { tenantId, organizationId, actor, people } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const row = await requireTeamspace(tenantId, String(req.params.teamspaceId))
    const binding = await prisma.docsTeamspaceGroupBinding.findFirst({
      where: {
        id: String(req.params.bindingId),
        tenantId,
        teamspaceId: String(req.params.teamspaceId),
        status: 'active',
      },
    })
    if (!row || !binding)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    let snapshot
    try {
      snapshot = await readCoreGroupSnapshot(organizationId, binding.orgGroupId)
    } catch (error) {
      await prisma.docsTeamspaceGroupBinding.update({
        where: { id: binding.id },
        data: {
          lastSyncStatus: 'failed',
          lastSyncError:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Core Group snapshot failed',
          updatedAt: stamp(),
        },
      })
      throw error
    }
    const sync = await applyDocsTeamspaceMembershipSnapshot({
      tenantId,
      teamspaceId: row.id,
      sourceType: 'org_group',
      sourceId: binding.orgGroupId,
      membershipIds: snapshot.membershipIds,
      allowGuests: row.allowGuests,
      people,
    })
    const updated = await prisma.docsTeamspaceGroupBinding.update({
      where: { id: binding.id },
      data: {
        lastSyncedAt: stamp(),
        lastSyncStatus: 'success',
        lastSyncError: null,
        updatedAt: stamp(),
      },
    })
    sendProjectsResult(res, {
      id: updated.id,
      groupId: updated.orgGroupId,
      sync,
    })
  })
)
router.delete(
  '/:teamspaceId/group-bindings/:bindingId',
  endpoint(async (req, res) => {
    const { tenantId, actor } = ctx(res)
    if (!actor.permissions.includes('docs.maintain'))
      return sendProjectsError(res, 'projects/forbidden')
    const binding = await prisma.docsTeamspaceGroupBinding.findFirst({
      where: {
        id: String(req.params.bindingId),
        tenantId,
        teamspaceId: String(req.params.teamspaceId),
      },
    })
    if (!binding)
      return sendProjectsError(res, 'projects/docs-teamspace-not-found')
    const sync = await applyDocsTeamspaceMembershipSnapshot({
      tenantId,
      teamspaceId: binding.teamspaceId,
      sourceType: 'org_group',
      sourceId: binding.orgGroupId,
      membershipIds: [],
      allowGuests: false,
      people: [],
    })
    await prisma.docsTeamspaceGroupBinding.delete({ where: { id: binding.id } })
    sendProjectsResult(res, { id: binding.id, removed: true, sync })
  })
)
export function createDocsTeamspacesRouter(
  _resolve: TeamEntitlementResolver = resolveTeamEntitlements
) {
  return router
}
