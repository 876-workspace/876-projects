import { createHash } from 'node:crypto'
import { PROJECT_UPDATE_DIGEST_KEY } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { resolveModuleEntitlements } from '../../platform/module-entitlements.js'
import {
  loadCoreTeamPeople,
  teamPrincipal,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { createNotificationRecord } from '../automation/index.js'
import { effectiveModules } from '../module-state/index.js'
import {
  isOrganizationAdminRole,
  type KnowledgeActor,
} from '../software/project-access.js'
import { hasFollowedUpdates } from './status-update-feed.service.js'

const DAY = 86_400
export const DIGEST_SUBJECT = 'project-updates-feed'

export function lastCompleteWeek(now: number) {
  const day = Math.floor(now / DAY)
  // 1970-01-01 was a Thursday (Monday = 0).
  const till = (day - ((day + 3) % 7)) * DAY
  return { from: till - 7 * DAY, till }
}

function personActor(
  organizationId: string,
  tenantId: string,
  person: CoreTeamPerson
): KnowledgeActor {
  return {
    kind: 'person',
    userId: person.userId,
    organizationId,
    executionId: null,
    delegatedProjectId: null,
    memberType: person.memberType,
    membershipId: person.membershipId,
    teamPrincipal: teamPrincipal(tenantId, person),
    isAdmin:
      person.memberType === 'member' &&
      isOrganizationAdminRole(person.organizationRole),
  }
}

async function projectsAvailable(organizationId: string) {
  const entitled = await resolveModuleEntitlements(organizationId)
  if (!entitled?.includes('projects')) return false
  const modules = await effectiveModules(organizationId, entitled)
  return modules.data?.includes('projects') ?? false
}

export async function deliverWeeklyUpdateDigests(now = nowUnixSeconds()) {
  const window = lastCompleteWeek(now)
  const directories = new Map<string, Promise<CoreTeamPerson[]>>()
  const modules = new Map<string, boolean>()
  let after: string | undefined
  let checked = 0,
    sent = 0,
    quiet = 0,
    denied = 0,
    failed = 0
  // Keyset pages cover the opted-in audience without loading the entire directory.
  while (true) {
    const audience = await prisma.preferenceValue.findMany({
      where: {
        key: PROJECT_UPDATE_DIGEST_KEY,
        scopeType: 'user',
        value: { equals: true },
        ...(after ? { id: { gt: after } } : {}),
      },
      orderBy: { id: 'asc' },
      take: 100,
      select: {
        id: true,
        organizationId: true,
        scopeId: true,
        updatedAt: true,
        revision: true,
      },
    })
    if (!audience.length) break
    for (const preference of audience) {
      checked += 1
      const { organizationId, scopeId: userId } = preference
      try {
        const key =
          'weekly-project-updates:' +
          createHash('sha256')
            .update(JSON.stringify([organizationId, userId, window.from]))
            .digest('hex')
        if (Number(preference.updatedAt) >= window.till) {
          quiet += 1
          continue
        }
        if (
          await prisma.notification.findUnique({
            where: { dedupeKey: key },
            select: { id: true },
          })
        )
          continue
        if (!modules.has(organizationId))
          modules.set(organizationId, await projectsAvailable(organizationId))
        if (!modules.get(organizationId)) {
          denied += 1
          continue
        }
        let pending = directories.get(organizationId)
        if (!pending) {
          pending = loadCoreTeamPeople(organizationId)
          directories.set(organizationId, pending)
        }
        const people = (await pending).filter(
          (item) =>
            item.userId === userId &&
            item.status === 'active' &&
            item.projectsAccess &&
            item.permissions.includes('projects.view')
        )
        const tenant = await prisma.tenant.findUnique({
          where: { organizationId },
          select: { id: true },
        })
        if (!tenant || people.length !== 1) {
          denied += 1
          continue
        }
        const actor = personActor(organizationId, tenant.id, people[0]!)
        if (
          !(await hasFollowedUpdates(
            { tenantId: tenant.id, actor },
            Math.max(window.from, Number(preference.updatedAt)),
            window.till
          ))
        ) {
          quiet += 1
          continue
        }
        // Recheck the opt-in; the notification never stores titles, author names, excerpts, counts or private links.
        const latest = await prisma.preferenceValue.findUnique({
          where: { id: preference.id },
          select: { value: true, revision: true },
        })
        if (latest?.value !== true || latest.revision !== preference.revision) {
          denied += 1
          continue
        }
        const result = await createNotificationRecord(tenant.id, {
          userId,
          kind: 'project_updates_digest',
          title: 'Catch up on your followed project updates',
          subjectType: DIGEST_SUBJECT,
          dedupeKey: key,
        })
        if (result) sent += 1
      } catch (error) {
        failed += 1
        getLogger('project-update-digest').warn(
          { error, organizationId },
          'Could not evaluate one weekly update digest'
        )
      }
    }
    after = audience.at(-1)!.id
    if (audience.length < 100) break
  }
  return { ...window, checked, sent, quiet, denied, failed }
}
