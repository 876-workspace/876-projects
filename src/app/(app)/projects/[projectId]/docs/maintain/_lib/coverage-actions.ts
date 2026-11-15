'use server'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export async function loadCoverageGaps(
  projectId: string,
  entity: string,
  startingAfter?: string
) {
  await requireAppAccess({ module: 'projects', permission: 'docs.maintain' })
  const { orgId } = await requireProjectsContext()
  return projects.docs.gaps(orgId, projectId, {
    entity,
    limit: 50,
    startingAfter,
  })
}

export async function createDocumentationIssue(input: {
  projectId: string
  entityId: string
}) {
  await requireAppAccess({ module: 'projects', permission: 'docs.maintain' })
  await requireAppAccess({ module: 'issues', permission: 'issues.create' })
  const { orgId, userId } = await requireProjectsContext()
  const entity = await projects.software.retrieve(
    orgId,
    input.projectId,
    input.entityId
  )
  if (entity.error) return { data: null, error: entity.error }
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  const issue = await projects.issues.create(
    orgId,
    {
      projectId: input.projectId,
      title: `Document ${entity.data.entity.name}`,
      workKind: 'documentation',
      creatorUserId: userId,
    },
    actorMembershipId ? { actorMembershipId } : {}
  )
  if (issue.error) return { data: null, error: issue.error }
  const link = await projects.software.link(
    orgId,
    input.projectId,
    entity.data.entity.id,
    { subjectType: 'issue', subjectId: issue.data.id, relation: 'documents' }
  )
  // Preserve the created Issue even if the separate link request fails.
  return {
    data: { id: issue.data.id, identifier: issue.data.identifier },
    error: link.error,
  }
}
