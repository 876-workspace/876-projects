import 'server-only'

import type { ClientError, Label } from '@876/projects/contracts'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { loadWorkflowStateOptions } from '@/features/projects/workflow-state-options'
import { projects } from '@/lib/clients/projects'

/** The names and choices an Issue list shows beside its rows. */
export type IssueListReference = {
  statuses: { key: string; label: string }[]
  projects: { id: string; name: string }[]
  members: { userId: string; label: string }[]
  /** People by user and by membership ID. */
  userLabels: Readonly<Record<string, string>>
  labels: Label[]
  currentUserId: string
  error: ClientError | null
}

export async function loadIssueReference(
  orgId: string,
  userId: string
): Promise<IssueListReference> {
  const [states, members, labels, projectList] = await Promise.all([
    loadWorkflowStateOptions(orgId),
    loadMemberLabels(orgId),
    projects.labels.list(orgId),
    projects.projects.list(orgId, { limit: 100 }),
  ])
  return {
    statuses: states.states.map(({ key, name }) => ({ key, label: name })),
    projects: (projectList.data?.data ?? []).map(({ id, name }) => ({
      id,
      name,
    })),
    members: [...(members.memberOptions ?? [])],
    userLabels: members.labels,
    labels: labels.data?.data ?? [],
    currentUserId: userId,
    error: states.error ?? members.error ?? labels.error ?? projectList.error,
  }
}
