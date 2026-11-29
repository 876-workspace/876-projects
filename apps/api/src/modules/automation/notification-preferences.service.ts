import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as repository from './notification-preferences.repository.js'
import {
  NOTIFICATION_KINDS,
  type UpdateNotificationPreferencesBody,
} from './notification-preferences.schemas.js'

export type SerializedNotificationPreferences = {
  object: 'projects.notification-preferences'
  userId: string
  kinds: { kind: string; enabled: boolean }[]
}

type Result =
  | { data: SerializedNotificationPreferences; error: null }
  | { data: null; error: ProjectsError }

function serialize(
  userId: string,
  disabled: readonly string[]
): SerializedNotificationPreferences {
  return {
    object: 'projects.notification-preferences',
    userId,
    kinds: NOTIFICATION_KINDS.map((kind) => ({
      kind,
      enabled: !disabled.includes(kind),
    })),
  }
}

/**
 * Recipients, among `userIds`, whose preferences allow `kind`. One query for
 * the whole batch; producers call this before creating Inbox items.
 */
export async function filterEnabledRecipients(
  tenantId: string,
  kind: string,
  userIds: readonly string[]
): Promise<string[]> {
  const unique = [...new Set(userIds)]
  if (unique.length === 0) return []
  const disabled = new Set(
    await repository.findUsersDisabling(tenantId, kind, unique)
  )
  return unique.filter((userId) => !disabled.has(userId))
}

export async function isNotificationEnabled(
  tenantId: string,
  userId: string,
  kind: string
): Promise<boolean> {
  return (await filterEnabledRecipients(tenantId, kind, [userId])).length > 0
}

export async function getNotificationPreferences(
  organizationId: string,
  userId: string
): Promise<Result> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  return {
    data: serialize(
      userId,
      await repository.findDisabledKinds(tenant.id, userId)
    ),
    error: null,
  }
}

export async function updateNotificationPreferences(
  organizationId: string,
  userId: string,
  body: UpdateNotificationPreferencesBody
): Promise<Result> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const disabled = new Set(await repository.findDisabledKinds(tenant.id, userId))
  for (const [kind, enabled] of Object.entries(body.kinds)) {
    if (enabled) disabled.delete(kind)
    else disabled.add(kind)
  }
  const next = [...disabled]
  await repository.saveDisabledKinds(
    tenant.id,
    userId,
    next,
    generateId('notificationPreference'),
    toDbUnixSeconds(nowUnixSeconds())
  )
  return { data: serialize(userId, next), error: null }
}
