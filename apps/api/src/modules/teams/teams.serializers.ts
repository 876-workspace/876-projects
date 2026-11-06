import type { SerializedTeam } from '@876/projects/teams'
import type { Team } from '../../db/generated/prisma/client.js'

export function serializeTeam(row: Team): SerializedTeam {
  return {
    object: 'projects.team',
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    key: row.key,
    slug: row.slug,
    parentTeamId: row.parentTeamId,
    description: row.description,
    icon: row.icon,
    color: row.color,
    accessMode: row.accessMode as SerializedTeam['accessMode'],
    nonMemberAccess: row.nonMemberAccess as SerializedTeam['nonMemberAccess'],
    allowGuests: row.allowGuests,
    triageEnabled: row.triageEnabled,
    triageApiEnabled: row.triageApiEnabled,
    triageOwnerUserId: row.triageOwnerUserId,
    triageRotationUserIds: row.triageRotationUserIds,
    status: row.status as SerializedTeam['status'],
    timezone: row.timezone,
    retiredAt: row.retiredAt == null ? null : Number(row.retiredAt),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}
