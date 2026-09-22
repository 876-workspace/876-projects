import { AppError } from '@876/ui/app-error'
import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'

import {
  formatOperatorDateOrDash,
  formatOperatorDuration,
} from './operator-format'
import { toOperatorTimeEntryRows } from './time-entries-data'
import { ReadOnlyTimeEntries } from './read-only-time-entries'
import { statusBadge } from './timesheets-data'

/**
 * The data half of the Timesheet detail, shared by every host. The header is
 * Console-local operator markup reusing the shared status badge; the entries
 * reuse the shared read-only table.
 */
export async function TimesheetDetailData({
  organizationId,
  base,
  timesheetId,
}: {
  organizationId: string
  /** The host's Projects root, e.g. `/projects` or `/workspace/acme/projects`. */
  base: string
  timesheetId: string
}) {
  const timesheetResult = await projects.timesheets.retrieve(
    organizationId,
    decodeURIComponent(timesheetId)
  )

  if (timesheetResult.error?.code === 'projects/timesheet-not-found') notFound()

  if (timesheetResult.error || !timesheetResult.data) {
    return (
      <AppError
        title="Timesheet could not be loaded"
        error={timesheetResult.error}
        variant="banner"
        showCode
      />
    )
  }

  const timesheet = timesheetResult.data
  const [projectsResult, issuesResult] = await Promise.all([
    projects.projects.list(organizationId, { limit: 100 }),
    projects.issues.list(organizationId, { limit: 100 }),
  ])

  const loadError = projectsResult.error ?? issuesResult.error
  const projectNames = new Map(
    (projectsResult.data?.data ?? []).map((project) => [
      project.id,
      project.name,
    ])
  )
  const issueTitles = new Map(
    (issuesResult.data?.data ?? []).map((issue) => [issue.id, issue.title])
  )
  const totals = timesheet.totals
  const minutesByProject = new Map<string, number>()
  for (const entry of timesheet.entries) {
    minutesByProject.set(
      entry.projectId,
      (minutesByProject.get(entry.projectId) ?? 0) +
        (entry.durationMinutes ?? 0)
    )
  }

  return (
    <div className="space-y-6">
      {loadError ? (
        <AppError
          title="Some timesheet details could not be loaded"
          error={loadError}
          variant="banner"
          showCode
        />
      ) : null}
      <div className="876-card space-y-2 px-4 py-4 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium">
            {formatOperatorDateOrDash(timesheet.periodStart)} –{' '}
            {formatOperatorDateOrDash(timesheet.periodEnd)}
          </span>
          {statusBadge(timesheet.status)}
        </div>
        <p className="text-muted-foreground">
          Submitted {formatOperatorDateOrDash(timesheet.submittedAt)} by{' '}
          {timesheet.userId} · Decided{' '}
          {formatOperatorDateOrDash(timesheet.decidedAt)} by{' '}
          {timesheet.decidedBy ?? '—'}
        </p>
        <p>
          {formatOperatorDuration(totals.totalMinutes)} total ·{' '}
          {formatOperatorDuration(totals.billableMinutes)} billable ·{' '}
          {totals.entryCount} {totals.entryCount === 1 ? 'entry' : 'entries'}
        </p>
        {minutesByProject.size > 0 ? (
          <ul className="text-muted-foreground space-y-1">
            {[...minutesByProject.entries()].map(([projectId, minutes]) => (
              <li key={projectId}>
                {projectNames.get(projectId) ?? projectId} ·{' '}
                {formatOperatorDuration(minutes)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <section className="space-y-3">
        <h2 className="text-[0.9375rem] font-semibold">
          Entries ({timesheet.entries.length})
        </h2>
        <ReadOnlyTimeEntries
          entries={toOperatorTimeEntryRows(
            timesheet.entries,
            projectNames,
            issueTitles
          )}
          detailBaseHref={`${base}/time`}
          issuesBaseHref={`${base}/issues`}
          emptyTitle="This timesheet has no entries."
        />
      </section>
    </div>
  )
}
