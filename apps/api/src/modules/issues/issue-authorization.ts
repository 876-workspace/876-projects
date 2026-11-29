import { getError, type ProjectsError } from '../../http/errors.js'
import { isWorkspaceMember } from '../../platform/workspace-membership.js'
export type IssueActor = {
  type: 'user' | 'agent' | 'system'
  id?: string | null
}

export async function authorizeIssueMutation(input: {
  organizationId: string
  actor: IssueActor
  assigneeUserId?: string | null
  permissions?: string[]
  action: 'create' | 'edit' | 'delete' | 'visibility'
}): Promise<ProjectsError | null> {
  if (
    input.permissions &&
    !input.permissions.includes(
      input.action === 'visibility' ? 'projects.edit' : `issues.${input.action}`
    )
  )
    return getError('projects/forbidden')
  if (input.actor.type === 'user') {
    if (!input.actor.id?.trim()) return getError('projects/forbidden')
    const member = await isWorkspaceMember(input.organizationId, input.actor.id)
    if (member === null) return getError('projects/identity-unavailable')
    if (!member) return getError('projects/forbidden')
  }
  if (input.actor.type === 'agent' && !input.actor.id?.trim())
    return getError('projects/forbidden')
  if (input.assigneeUserId) {
    const member = await isWorkspaceMember(
      input.organizationId,
      input.assigneeUserId
    )
    if (member === null) return getError('projects/identity-unavailable')
    if (!member) return getError('projects/invalid-issue-assignee')
  }
  return null
}
