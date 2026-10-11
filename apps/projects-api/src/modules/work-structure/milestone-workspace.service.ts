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
  const phase = await core.retrieveMilestone(organizationId, milestoneId)
  if (phase.error || !phase.data)
    return {
      data: null,
      error: phase.error ?? getError('projects/milestone-not-found'),
    }

  const [summary, outcome, issues] = await Promise.all([
    milestoneDetails.milestoneSummary(organizationId, phase.data.id),
    planning.retrieveMilestonePlanning(organizationId, phase.data.id),
    repository.listMilestoneWorkspaceIssues(
      phase.data.tenantId,
      phase.data.id,
      options
    ),
  ])
  const failed = summary.error ?? outcome.error
  if (failed) return { data: null, error: failed }
  const planningData = milestonePlanningSchema.parse(outcome.data)

  return {
    data: {
      object: 'projects.phase-workspace',
      phase: phase.data,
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
      updatedAt: phase.data.updatedAt,
    },
    error: null,
  }
}
