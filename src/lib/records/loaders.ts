import 'server-only'

import { cache } from 'react'

import { projects } from '@/lib/clients/projects'

/*
 * The reads a record's layout shares with its pages and its title. Each is
 * request-cached, so the header adds no read the page makes anyway.
 */

export const loadIssue = cache((orgId: string, issueRef: string) =>
  projects.issues.retrieve(orgId, issueRef)
)

export const loadIssueComments = cache((orgId: string, issueId: string) =>
  projects.comments.list(orgId, issueId, { limit: 100 })
)

export const loadSubIssues = cache((orgId: string, issueId: string) =>
  projects.issues.list(orgId, { parent: issueId, order: 'manual', limit: 100 })
)

export const loadWorkflowStates = cache(
  (orgId: string, teamId: string | undefined) =>
    projects.workflowStates.list(orgId, { teamId })
)

export const loadProject = cache((orgId: string, projectId: string) =>
  projects.projects.retrieve(orgId, projectId)
)

/** The project with what its overview shows. */
export const loadProjectOverview = cache((orgId: string, projectId: string) =>
  projects.projects.overview(orgId, projectId)
)

/** The goal with its summary. The page reads the goal's issues itself. */
export const loadGoal = cache((orgId: string, goalId: string) =>
  projects.goals.workspace.retrieve(orgId, goalId, { limit: 1 })
)

export const loadInitiative = cache((orgId: string, initiativeId: string) =>
  projects.initiatives.retrieve(orgId, initiativeId)
)

export const loadTeam = cache((orgId: string, teamId: string) =>
  projects.teams.retrieve(orgId, teamId)
)

export const loadCycle = cache((orgId: string, cycleId: string) =>
  projects.cycles.retrieve(orgId, cycleId)
)

export const loadPlan = cache(
  (orgId: string, projectId: string, planId: string) =>
    projects.plans.retrieve(orgId, projectId, planId)
)

export const loadRun = cache((orgId: string, runId: string) =>
  projects.delivery.runs.retrieve(orgId, runId)
)

export const loadRunExecutions = cache((orgId: string, runId: string) =>
  projects.delivery.executions.list(orgId, runId)
)

export const loadRunTasks = cache((orgId: string, runId: string) =>
  projects.delivery.tasks.list(orgId, runId)
)

export const loadRunTaskRollups = cache((orgId: string, runId: string) =>
  projects.runtime.taskRollups(orgId, runId)
)
