import { AppError } from '@876/ui/app-error'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getTimeClient } from '@/lib/clients/time'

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
  const [timesheetsResult, entriesResult, projectResult, members] = await Promise.all([
    time.timesheets.list(orgId, { status: 'submitted' }),
    time.entries.list(orgId, { approvalStatus: 'submitted', contextService: 'projects' }),
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  const loadError =
    timesheetsResult.error ?? entriesResult.error ?? projectResult.error ?? members.error
  const timesheets = timesheetsResult.data?.data ?? []
  const projectNames = new Map(
    (projectResult.data?.data ?? []).map((project) => [project.id, project.name])
  )
  const entriesByTimesheet = toEntriesByTimesheet(entriesResult.data?.data ?? [], projectNames)

  return (
    <div className="space-y-4">
      {loadError ? (
        <AppError title="Some timesheet data could not be loaded" error={loadError} variant="banner" />
      ) : null}
      {timesheets.length === 0 ? (
        <div className="876-card text-muted-foreground px-5 py-10 text-center text-sm">
          No timesheets are waiting for approval.
        </div>
      ) : (
        timesheets.map((timesheet) => (
          <TimesheetCard
            key={timesheet.id}
            timesheet={timesheet}
            entries={entriesByTimesheet[timesheet.id] ?? []}
            isOwner={timesheet.workerId === userId}
            canApprove
            submittedBy={members.labels[timesheet.workerId] ?? null}
            decidedBy={timesheet.decidedBy ? (members.labels[timesheet.decidedBy] ?? null) : null}
          />
        ))
      )}
    </div>
  )
}
