import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getTimeClient } from '@/lib/clients/time'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { toEntriesByTimesheet } from './time-summary-rows'
import { TimesheetCard } from './timesheet-card'

export async function TimesheetApprovalsData({
  orgId,
  userId,
}: {
  orgId: string
  userId: string
}) {
  const time = await getTimeClient()
  const [timesheetsResult, entriesResult, projectResult, members] =
    await Promise.all([
      time.timesheets.list(orgId, { status: 'submitted' }),
      time.entries.list(orgId, {
        approvalStatus: 'submitted',
        contextService: 'projects',
      }),
      projects.projects.list(orgId, { limit: 100 }),
      loadMemberLabels(orgId),
    ])

  const loadError =
    timesheetsResult.error ??
    entriesResult.error ??
    projectResult.error ??
    members.error
  const timesheets = timesheetsResult.data?.data ?? []
  const projectNames = new Map(
    (projectResult.data?.data ?? []).map((project) => [
      project.id,
      project.name,
    ])
  )
  const entriesByTimesheet = toEntriesByTimesheet(
    entriesResult.data?.data ?? [],
    projectNames
  )

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <ProjectsNotice
          title="Some timesheet data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      {timesheets.length === 0 ? (
        <ProjectsCard className="text-fg-muted px-5 py-10 text-center text-[12.5px]">
          No timesheets are waiting for approval.
        </ProjectsCard>
      ) : (
        timesheets.map((timesheet) => (
          <TimesheetCard
            key={timesheet.id}
            timesheet={timesheet}
            entries={entriesByTimesheet[timesheet.id] ?? []}
            isOwner={timesheet.workerId === userId}
            canApprove
            submittedBy={members.labels[timesheet.workerId] ?? null}
            decidedBy={
              timesheet.decidedBy
                ? (members.labels[timesheet.decidedBy] ?? null)
                : null
            }
          />
        ))
      )}
    </div>
  )
}
