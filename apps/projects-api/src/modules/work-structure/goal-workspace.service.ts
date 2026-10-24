import { getError, type ProjectsError } from '../../http/errors.js'
import { goalPlanningSchema } from '@876/projects/contracts'
import * as goalDetails from './goal-details.service.js'
import * as planning from './goal-planning.service.js'
import * as repository from './goal-details.repository.js'
import * as core from './work-structure.service.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export async function retrieve(
  organizationId: string,
  goalId: string,
  options: { limit: number; startingAfter?: string }
): Promise<ServiceResult<unknown>> {
  const goal = await core.retrieveGoal(organizationId, goalId)
  if (goal.error || !goal.data)
    return {
      data: null,
      error: goal.error ?? getError('projects/goal-not-found'),
    }

  const [summary, planningResult, issues] = await Promise.all([
    goalDetails.goalSummary(organizationId, goal.data.id),
    planning.retrieveGoalPlanning(organizationId, goal.data.id),
    repository.listGoalWorkspaceIssues(
      goal.data.tenantId,
      goal.data.id,
      options
    ),
  ])
  const failed = summary.error ?? planningResult.error
  if (failed) return { data: null, error: failed }
  const planningData = goalPlanningSchema.parse(planningResult.data)

  return {
    data: {
      object: 'projects.goal-workspace',
      goal: goal.data,
      summary: summary.data,
      planning: {
        ...planningData,
        sections: planningData.sections.map((section) => ({
          ...section,
          bodyMarkdown:
            section.bodyMarkdown.length > 1200
              ? `${section.bodyMarkdown.slice(0, 1200)}…`
              : section.bodyMarkdown,
        })),
      },
      issues,
      updatedAt: goal.data.updatedAt,
    },
    error: null,
  }
}
