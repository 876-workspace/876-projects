import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getTimeClient, timePeriodToDateRange } from '@/lib/clients/time'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import type { TimePeriod } from '@/types/time'

import { TimeEntriesPanel } from './time-entries-panel'
import { todayEntryDate } from './time-entry-input'
import { toTimeEntryRows } from './time-entry-rows'
import {
  entriesInPeriod,
  newestTimesheetFirst,
  timesheetForPeriod,
  toEntriesByTimesheet,
} from './time-summary-rows'
import { TimesheetCard } from './timesheet-card'
import { TimesheetCreateButton } from './timesheet-create-button'

type Props = {
  orgId: string
  userId: string
  period: TimePeriod
  entryParam?: string
  canEdit: boolean
}

function baseHref(period: TimePeriod): string {
  return `/time?from=${period.from}&to=${period.to}`
}

export async function MyTimeData({
  orgId,
  userId,
  period,
  entryParam,
  canEdit,
}: Props) {
  const time = await getTimeClient()
  const range = timePeriodToDateRange(period)
  const [
    entriesResult,
    timesheetsResult,
    projectResult,
    issuesResult,
    members,
  ] = await Promise.all([
    time.entries.list(orgId, {
      workerId: userId,
      from: range.from,
      to: range.to,
      contextService: 'projects',
    }),
    time.timesheets.list(orgId, { workerId: userId }),
    projects.projects.list(orgId, { limit: 100 }),
    projects.issues.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  const loadError =
    entriesResult.error ??
    timesheetsResult.error ??
    projectResult.error ??
    issuesResult.error ??
    members.error
  const entries = entriesResult.data?.data ?? []
  const timesheets = newestTimesheetFirst(timesheetsResult.data?.data ?? [])
  const projectOptions = (projectResult.data?.data ?? []).map((project) => ({
    id: project.id,
    name: project.name,
  }))
  const projectNames = new Map(
    projectOptions.map((project) => [project.id, project.name])
  )
  const issueTitles = new Map(
    (issuesResult.data?.data ?? []).map((issue) => [issue.id, issue.title])
  )
  const periodEntries = entriesInPeriod(entries, period)
  const entriesByTimesheet = toEntriesByTimesheet(entries, projectNames)
  const periodSheet = timesheetForPeriod(timesheets, period)
  const editingEntry =
    entryParam && entryParam !== 'new'
      ? (periodEntries.find((entry) => entry.id === entryParam) ?? null)
      : null
  const workerLabels: Record<string, string> = {}
  for (const [id, label] of Object.entries(members.labels ?? {}))
    workerLabels[id] = label

  return (
    <div className="flex flex-col gap-6">
      {loadError ? (
        <ProjectsNotice
          title="Some time data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <p className="text-fg-muted text-[12.5px]">
        The timer lives in the sidebar footer. Time here reads from the shared
        Time service.
      </p>
      <section className="flex flex-col gap-3">
        <h2 className="text-fg text-[13.5px] font-medium">
          Entries in this period
        </h2>
        <TimeEntriesPanel
          rows={toTimeEntryRows(
            periodEntries,
            { projectNames, issueTitles },
            workerLabels
          )}
          projects={projectOptions}
          baseHref={baseHref(period)}
          defaultDate={todayEntryDate()}
          canEdit={canEdit}
          createOpen={entryParam === 'new'}
          editingEntry={editingEntry}
          emptyTitle="No time logged in this period."
        />
      </section>
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-fg text-[13.5px] font-medium">Timesheets</h2>
          {canEdit && !periodSheet ? (
            <TimesheetCreateButton period={period} />
          ) : null}
        </div>
        {timesheets.length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">No timesheets yet.</p>
        ) : (
          timesheets.map((timesheet) => (
            <TimesheetCard
              key={timesheet.id}
              timesheet={timesheet}
              entries={entriesByTimesheet[timesheet.id] ?? []}
              isOwner={canEdit && timesheet.workerId === userId}
              canApprove={false}
              submittedBy={members.labels[timesheet.workerId] ?? null}
              decidedBy={
                timesheet.decidedBy
                  ? (members.labels[timesheet.decidedBy] ?? null)
                  : null
              }
            />
          ))
        )}
      </section>
    </div>
  )
}
