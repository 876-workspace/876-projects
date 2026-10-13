import { getError, type ProjectsError } from '../../http/errors.js'
import { milestonePlanningSchema } from '@876/projects/contracts'
import * as milestoneDetails from './milestone-details.service.js'
import * as planning from './milestone-planning.service.js'
import * as repository from './milestone-details.repository.js'
import * as core from './work-structure.service.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export async function retrieve(
  organizationId: string,
  milestoneId: string,
  options: { limit: number; startingAfter?: string }
): Promise<ServiceResult<unknown>> {
  const milestone = await core.retrieveMilestone(organizationId, milestoneId)
  if (milestone.error || !milestone.data)
    return {
      data: null,
      error: milestone.error ?? getError('projects/milestone-not-found'),
    }

  const [summary, planningResult, issues] = await Promise.all([
    milestoneDetails.milestoneSummary(organizationId, milestone.data.id),
    planning.retrieveMilestonePlanning(organizationId, milestone.data.id),
    repository.listMilestoneWorkspaceIssues(
      milestone.data.tenantId,
      milestone.data.id,
      options
    ),
  ])
  const failed = summary.error ?? planningResult.error
  if (failed) return { data: null, error: failed }
  const planningData = milestonePlanningSchema.parse(planningResult.data)

  return {
    data: {
      object: 'projects.milestone-workspace',
      milestone: milestone.data,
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
      updatedAt: milestone.data.updatedAt,
    },
    error: null,
  }
}
