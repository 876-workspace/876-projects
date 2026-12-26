import type { Timesheet } from '@876/projects/shared/time/index'

import { Card } from '@/design-system/data/card'
import { FailureNotice } from '@/design-system/data/failure-notice'
import { projects } from '@/lib/clients/projects'
import { getTimeClient, unixSecondsToDateOnly } from '@/lib/clients/time'
import { listRowsActor } from '@/lib/views/view-api'
import type { TimePeriod } from '@/types/time'

import { formatMinutesToHMM } from '../ui/duration.js'
import { formatTimePeriod, inPeriod, timeWeekHref } from './time-period.js'
import { TimePeriodNav } from './time-period-nav.js'
import { TimesheetCard } from './timesheet-card.js'
import { TimesheetCreateButton } from './timesheet-create-button.js'

const RESOURCE = 'projects.time-entries'

const periodOf = ({ periodStart, periodEnd }: Timesheet): TimePeriod => ({
  from: Date.parse(`${periodStart}T00:00:00Z`) / 1000,
  to: Date.parse(`${periodEnd}T23:59:59Z`) / 1000,
})

/** Sheets that still wait for the person, whichever week they are from. */
const needsWork = ({ status }: Timesheet) =>
  status === 'draft' || status === 'rejected'

/** One week of a person's own time: what it adds up to and its timesheet. */
export async function TimeWeek({
  orgId,
  userId,
  period,
  current,
  canEdit,
}: {
  orgId: string
  userId: string
  period: TimePeriod
  current: TimePeriod
  canEdit: boolean
}) {
  const [time, actor] = await Promise.all([
    getTimeClient(),
    listRowsActor(RESOURCE, orgId, userId),
  ])
  const [week, sheets] = await Promise.all([
    projects.listViews.rows(
      orgId,
      RESOURCE,
      {
        view: 'system:mine',
        filter: { logic: 'and', conditions: [inPeriod(period)] },
        limit: 1,
      },
      actor
    ),
    time.timesheets.list(orgId, { workerId: userId }),
  ])
  const from = unixSecondsToDateOnly(period.from)
  const to = unixSecondsToDateOnly(period.to)
  const all = sheets.data?.data ?? []
  const own = all.find(
    ({ periodStart, periodEnd }) => periodStart === from && periodEnd === to
  )
  const waiting = all.filter((sheet) => sheet !== own && needsWork(sheet))
  const minutes = week.data?.totals?.totalMinutes

  return (
    <Card size="sm" className="px-card gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <TimePeriodNav period={period} current={current} />
        {minutes === undefined ? null : (
          <p className="text-fg-muted text-small">
            <span className="text-fg font-medium tabular-nums">
              {formatMinutesToHMM(minutes)}
            </span>{' '}
            hours logged
          </p>
        )}
        {canEdit && !sheets.error && !own ? (
          <span className="ml-auto">
            <TimesheetCreateButton period={period} />
          </span>
        ) : null}
      </div>
      {week.error || sheets.error ? (
        <FailureNotice
          label="Some time data could not be loaded"
          error={week.error ?? sheets.error}
        />
      ) : null}
      {own ? (
        <TimesheetCard
          key={own.id}
          timesheet={own}
          period={formatTimePeriod(period)}
          canEdit={canEdit}
        />
      ) : null}
      {waiting.map((sheet) => (
        <TimesheetCard
          key={sheet.id}
          timesheet={sheet}
          period={formatTimePeriod(periodOf(sheet))}
          href={timeWeekHref(periodOf(sheet))}
          canEdit={canEdit}
        />
      ))}
    </Card>
  )
}
