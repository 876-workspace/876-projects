import type { Issue } from '@876/projects/contracts'

import { UNKNOWN_PERSON } from '@/lib/people/display'

import type { IssueListReference } from './load-issue-reference'

/** The value an Issue has for a field lists group by. */
export function issueGroupValue(issue: Issue, field: string): string | null {
  switch (field) {
    case 'status':
      return issue.status
    case 'category':
      return issue.state?.category ?? null
    case 'priority':
      return issue.priority
    case 'type':
      return issue.typeKey
    case 'workKind':
      return issue.workKind ?? null
    case 'assignee':
      return issue.assigneeUserId
    case 'project':
      return issue.projectId
    case 'team':
      return issue.teamId ?? null
    case 'goal':
      return issue.goal?.id ?? null
    case 'cycle':
      return issue.cycleId
    case 'release':
      return issue.releaseId ?? null
    default:
      return null
  }
}

/** The name of the group an Issue is in, when the field's options lack it. */
export function issueGroupLabel(
  issue: Issue,
  field: string,
  reference: Pick<IssueListReference, 'projects' | 'userLabels'>,
  /** Names the view already looked up, by field and ID. */
  known: Readonly<Record<string, Readonly<Record<string, string>>>>
): string | undefined {
  const value = issueGroupValue(issue, field)
  switch (field) {
    case 'status':
      return issue.state?.name
    case 'type':
      return issue.type?.name
    case 'assignee':
      return value
        ? (reference.userLabels[value] ?? UNKNOWN_PERSON)
        : 'Unassigned'
    case 'project':
      return value ? projectName(issue, reference.projects) : 'No project'
    case 'goal':
      return issue.goal?.name ?? 'No goal'
    case 'cycle':
      return value ? (known.cycle?.[value] ?? 'Cycle') : 'No cycle'
    case 'release':
      return value ? (known.release?.[value] ?? 'Release') : 'No release'
    default:
      return undefined
  }
}

export function projectName(
  issue: Issue,
  projects: IssueListReference['projects']
): string {
  if (!issue.projectId) return 'No project'
  return (
    projects.find((project) => project.id === issue.projectId)?.name ??
    issue.projectKey
  )
}
