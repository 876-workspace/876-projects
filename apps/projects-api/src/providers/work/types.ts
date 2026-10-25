import type { ProjectsError } from '../../http/errors.js'
import type { AppError } from '@876/core'
export type * from '@876/work'
type WorkSdkClient = ReturnType<typeof import('@876/work/service').create876WorkServiceClient>
type ProjectsWorkClient = {
  calendars: Pick<WorkSdkClient['calendars'], 'list' | 'create'>
  events: Pick<WorkSdkClient['events'], 'list' | 'retrieve' | 'create' | 'update' | 'delete' | 'recurrence'>
  eventParticipants: Pick<WorkSdkClient['eventParticipants'], 'create' | 'update' | 'delete'>
  reminders: Pick<WorkSdkClient['reminders'], 'list' | 'retrieve' | 'create' | 'update' | 'delete' | 'recurrence'>
}

export interface WorkProvider {
  workClient(): ProjectsWorkClient
  resolveProjectsCalendarId(organizationId: string, createdBy: string): Promise<string | ProjectsError>
  workErrorToProjects(error: AppError | null | undefined): ProjectsError
  projectsIssueWorkContext(issueId: string): { service: 'projects'; resource: 'issue'; id: string }
  projectsGoalWorkContext(goalId: string): { service: 'projects'; resource: 'goal'; id: string }
  projectsEventWorkContext(eventId: string): { service: 'projects'; resource: 'event'; id: string }
  projectsProjectWorkContext(projectId: string): { service: 'projects'; resource: 'project'; id: string }
}
