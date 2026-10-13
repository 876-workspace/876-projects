import { AppError } from '@876/ui/app-error'
import { MilestoneList } from '@876/projects-ui/milestone-list'

import type { MilestoneStatus } from '../milestone-status'
import { projects } from '@/lib/clients/projects'

/**
 * The data half of the Milestones list, shared by every host.
 */
export async function MilestonesData({
  organizationId,
  base,
  status,
}: {
  organizationId: string
  /** The host's Projects root, e.g. `/projects` or `/workspace/acme/projects`. */
  base: string
  /** Already narrowed by the route's isMilestoneStatus guard. */
  status?: MilestoneStatus
}) {
  const [milestonesResult, projectsResult] = await Promise.all([
    projects.milestones.listAll(
      organizationId,
      status ? { status } : undefined
    ),
    projects.projects.list(organizationId, { limit: 100 }),
  ])

  const loadError = milestonesResult.error ?? projectsResult.error

  return (
    <div className="space-y-3">
      {loadError ? (
        <AppError
          title="Some milestone data could not be loaded"
          error={loadError}
          variant="banner"
          showCode
        />
      ) : null}
      <MilestoneList
        milestones={milestonesResult.data?.data ?? []}
        projects={projectsResult.data?.data ?? []}
        milestonesHref={`${base}/milestones`}
      />
    </div>
  )
}
