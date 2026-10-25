import type { ProjectsError } from '../../http/errors.js'
import type { ClientError } from '@876/projects'
import type { WorkOperations } from '@876/projects/host-contracts/work'
export type * from '@876/projects/host-contracts/work'

export interface WorkProvider {
  workClient(): WorkOperations
  resolveProjectsCalendarId(
    organizationId: string,
    createdBy: string
  ): Promise<string | ProjectsError>
  workErrorToProjects(error: ClientError | null | undefined): ProjectsError
  projectsIssueWorkContext(issueId: string): {
    service: 'projects'
    resource: 'issue'
    id: string
  }
  projectsGoalWorkContext(goalId: string): {
    service: 'projects'
    resource: 'goal'
    id: string
  }
  projectsEventWorkContext(eventId: string): {
    service: 'projects'
    resource: 'event'
    id: string
  }
  projectsProjectWorkContext(projectId: string): {
    service: 'projects'
    resource: 'project'
    id: string
  }
}
