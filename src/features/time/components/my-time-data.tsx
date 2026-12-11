import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getTimeClient, timePeriodToDateRange } from '@/lib/clients/time'
import type { TimePeriod } from '@/types/time'

import { TimeEntriesPanel } from './time-entries-panel.js'
import { todayEntryDate } from './time-entry-input.js'
import { toTimeEntryRows } from './time-entry-rows.js'
import {
  entriesInPeriod,
  newestTimesheetFirst,
  timesheetForPeriod,
  toEntriesByTimesheet,
} from './time-summary-rows.js'
import { TimesheetCard } from './timesheet-card.js'
import { TimesheetCreateButton } from './timesheet-create-button.js'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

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
  const entriesUnavailable = Boolean(entriesResult.error)
  const timesheetsUnavailable = Boolean(timesheetsResult.error)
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
  const totalMinutes = periodEntries.reduce(
    (sum, entry) => sum + (entry.durationMinutes ?? 0),
    0
  )
  const hasDurationData = periodEntries.some(
    (entry) => entry.durationMinutes !== null
  )
  const editingEntry =
    entryParam && entryParam !== 'new'
      ? (periodEntries.find((entry) => entry.id === entryParam) ?? null)
      : null
  const workerLabels: Record<string, string> = {}
  for (const [id, label] of Object.entries(members.labels ?? {}))
    workerLabels[id] = label

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {loadError ? (
        <div
          role="alert"
          className="border-line text-caption flex items-start gap-2 border-y py-2"
        >
          <span
            aria-hidden="true"
            className="bg-warn mt-1.5 size-1.5 shrink-0 rounded-full"
          />
          <p className="text-fg-muted min-w-0">
            <span className="text-fg font-medium">
              Some time data could not be loaded
            </span>{' '}
            {loadError.message}
          </p>
        </div>
      ) : null}
      <Card>
        <CardContent>
          <dl className="grid grid-cols-2 sm:grid-cols-3">
            <div className="pr-4">
              <dt className="text-fg-muted text-small">Hours this period</dt>
              <dd className="text-fg text-stat mt-1 font-medium tabular-nums">
                {entriesUnavailable
                  ? 'Unavailable'
                  : hasDurationData
                  ? `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`
                  : '—'}
              </dd>
            </div>
            <div className="border-line border-l pl-4 sm:px-5">
              <dt className="text-fg-muted text-small">Entries</dt>
              <dd className="text-fg text-stat mt-1 font-medium tabular-nums">
                {entriesUnavailable ? 'Unavailable' : periodEntries.length}
              </dd>
            </div>
            <div className="border-line col-span-2 border-t pt-3 sm:col-span-1 sm:border-t-0 sm:border-l sm:px-5 sm:pt-0">
              <dt className="text-fg-muted text-small">Timesheet</dt>
              <dd className="text-fg text-body mt-1 font-medium capitalize">
                {timesheetsUnavailable ? 'Unavailable' : (periodSheet?.status ?? 'No timesheet')}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Entries in this period</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {entriesUnavailable ? (
            <p className="text-fg-muted px-4 py-3 text-small">Time entries are unavailable.</p>
          ) : (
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
          )}
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {entriesUnavailable ? 'Entry count unavailable' : `${periodEntries.length} entries in this view`}
        </CardFooter>
      </Card>
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-fg text-small font-medium">Timesheets</h2>
          {canEdit && !timesheetsUnavailable && !periodSheet ? (
            <TimesheetCreateButton period={period} />
          ) : null}
        </div>
        {timesheetsUnavailable ? (
          <p className="text-fg-muted text-small">Timesheets are unavailable.</p>
        ) : timesheets.length === 0 ? (
          <p className="text-fg-muted text-small">No timesheets yet.</p>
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
