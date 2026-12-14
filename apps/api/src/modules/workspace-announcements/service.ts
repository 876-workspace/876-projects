import {
  workspaceAnnouncementSchema,
  type CreateWorkspaceAnnouncementInput,
  type WorkspaceAnnouncement,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { WorkspaceAnnouncement as AnnouncementRow } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { resolveTenant } from '../tenants/index.js'

const visibleLimit = 10
const historyLimit = 100

function serialize(row: AnnouncementRow): WorkspaceAnnouncement {
  return workspaceAnnouncementSchema.parse({
    object: 'projects.workspace-announcement',
    id: row.id,
    title: row.title,
    message: row.message,
    tone: row.tone,
    dismissible: row.dismissible,
    startsAt: fromDbUnixSeconds(row.startsAt),
    endsAt: row.endsAt == null ? null : fromDbUnixSeconds(row.endsAt),
    withdrawnAt:
      row.withdrawnAt == null ? null : fromDbUnixSeconds(row.withdrawnAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
  })
}

export async function listAnnouncements(
  organizationId: string,
  visibleOnly: boolean
): Promise<ServiceResult<WorkspaceAnnouncement[]>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const rows = await prisma.workspaceAnnouncement.findMany({
    where: visibleOnly
      ? {
          tenantId: tenant.id,
          withdrawnAt: null,
          startsAt: { lte: now },
          OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        }
      : { tenantId: tenant.id },
    orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
    take: visibleOnly ? visibleLimit : historyLimit,
  })
  return { data: rows.map(serialize), error: null }
}

export async function createAnnouncement(
  organizationId: string,
  input: CreateWorkspaceAnnouncementInput,
  actorUserId: string | null
): Promise<ServiceResult<WorkspaceAnnouncement>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const now = nowUnixSeconds()
  const startsAt = input.startsAt ?? now
  const endsAt = input.endsAt ?? null
  if (endsAt !== null && endsAt <= Math.max(startsAt, now))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'endsAt',
        description:
          'The end time must be after the start time and in the future.',
      }),
    }
  const row = await prisma.workspaceAnnouncement.create({
    data: {
      id: generateId('workspaceAnnouncement'),
      tenantId: tenant.id,
      title: input.title ?? null,
      message: input.message,
      tone: input.tone ?? 'info',
      dismissible: input.dismissible ?? true,
      startsAt: toDbUnixSeconds(startsAt),
      endsAt: endsAt === null ? null : toDbUnixSeconds(endsAt),
      createdBy: actorUserId,
      createdAt: toDbUnixSeconds(now),
    },
  })
  return { data: serialize(row), error: null }
}

export async function withdrawAnnouncement(
  organizationId: string,
  id: string
): Promise<ServiceResult<WorkspaceAnnouncement>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const where = { tenantId: tenant.id, id }
  await prisma.workspaceAnnouncement.updateMany({
    where: { ...where, withdrawnAt: null },
    data: { withdrawnAt: toDbUnixSeconds(nowUnixSeconds()) },
  })
  const row = await prisma.workspaceAnnouncement.findFirst({ where })
  return row
    ? { data: serialize(row), error: null }
    : {
        data: null,
        error: getError('projects/workspace-announcement-not-found'),
      }
}
