import { prisma } from '../../db/index.js'
import {
  loadCoreTeamPeople,
  teamPrincipal,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import {
  createNotificationRecord,
  filterEnabledRecipients,
} from '../automation/index.js'
import { evaluateProjectAccess } from '../software/project-access.js'
import { canReadTeamIssue } from '../teams/index.js'
import type { SerializedIssue } from './issues.serializers.js'
import type { AutoCloseCandidate } from './issue-auto-close.repository.js'

export async function notifyOfAutomaticClose(
  candidate: AutoCloseCandidate,
  issue: SerializedIssue,
  directories: Map<string, Promise<CoreTeamPerson[]>>
) {
  let people = directories.get(candidate.organizationId)
  if (!people) {
    people = loadCoreTeamPeople(candidate.organizationId)
    directories.set(candidate.organizationId, people)
  }
  const [directory, followers, project] = await Promise.all([
    people,
    prisma.follower.findMany({
      where: {
        tenantId: candidate.tenantId,
        subjectType: 'work-item',
        subjectId: candidate.id,
        unsubscribed: false,
      },
      select: { userId: true },
    }),
    issue.projectId
      ? prisma.project.findFirst({
          where: { tenantId: candidate.tenantId, id: issue.projectId },
          select: { id: true, tenantId: true, visibility: true },
        })
      : null,
  ])
  if (issue.projectId && !project) return

  const allowed = new Set(followers.map((follower) => follower.userId))
  const recipients = new Set<string>()
  for (const person of directory) {
    if (
      !allowed.has(person.userId) ||
      person.status !== 'active' ||
      !person.projectsAccess ||
      !person.permissions.includes('issues.view')
    )
      continue
    const principal = teamPrincipal(candidate.tenantId, person)
    if (!(await canReadTeamIssue(principal, candidate.teamId))) continue
    if (project) {
      const projectAccess = await evaluateProjectAccess(
        project,
        {
          kind: 'person',
          userId: person.userId,
          executionId: null,
          delegatedProjectId: null,
          organizationId: candidate.organizationId,
          membershipId: person.membershipId,
          memberType: person.memberType,
          teamPrincipal: principal,
        },
        'read'
      )
      if (!projectAccess.allowed) continue
    }
    recipients.add(person.userId)
  }
  for (const userId of await filterEnabledRecipients(
    candidate.tenantId,
    'automation',
    [...recipients]
  )) {
    await createNotificationRecord(candidate.tenantId, {
      userId,
      kind: 'automation',
      title: `${issue.identifier} was closed after inactivity`,
      subjectType: 'work-item',
      subjectId: candidate.id,
      preferenceChecked: true,
      dedupeKey: `issue-auto-close:${candidate.tenantId}:${candidate.id}:${issue.revision}:${userId}`,
    })
  }
}
