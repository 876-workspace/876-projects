import { personLabel } from '@/lib/people/display'
import type { TimesheetEvent } from '@876/projects/shared/time/index'

import { Badge } from '@/components/ui/components/badge'

import { formatMinutesToHMM } from './duration.js'
import type { TimeEntryRow } from './shared.js'

export type TimeEntryDetailProps = {
  entry: TimeEntryRow
  /** Host-owned edit destination. */
  editHref: string
  history?: readonly TimesheetEvent[]
  /** Host-resolved actor display names keyed by actor user id. */
  actorLabels?: Readonly<Record<string, string>>
}

function formatClock(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDay(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

/**
 * Sheet body for one time entry. Pure display plus an `editHref` string —
 * safe to render from a server host. History comes from the host as plain
 * `TimesheetEvent` data; actor names resolve through `actorLabels`.
 */
export function TimeEntryDetail({
  entry,
  editHref,
  history = [],
  actorLabels = {},
}: TimeEntryDetailProps) {
  const times =
    entry.startedAt !== null && entry.endedAt !== null
      ? `${formatClock(entry.startedAt)} – ${formatClock(entry.endedAt)}`
      : entry.startedAt !== null
        ? `Started ${formatClock(entry.startedAt)} · running`
        : 'No times recorded'

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">
            {entry.contextLabel}
          </h2>
          <p className="text-muted-foreground text-sm">{entry.workDate}</p>
        </div>
        <a href={editHref} className="text-info text-sm font-medium hover:underline">
          Edit
        </a>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="text-muted-foreground text-xs">Times</dt>
          <dd className="mt-0.5">{times}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Duration</dt>
          <dd className="mt-0.5 tabular-nums">
            {entry.durationMinutes !== null
              ? formatMinutesToHMM(entry.durationMinutes)
              : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Worker</dt>
          <dd className="mt-0.5">{entry.workerLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Approval</dt>
          <dd className="mt-0.5">
            <Badge
              variant={
                entry.approvalStatus === 'approved'
                  ? 'success'
                  : entry.approvalStatus === 'rejected'
                    ? 'destructive'
                    : entry.approvalStatus === 'submitted'
                      ? 'info'
                      : 'secondary'
              }
            >
              {entry.approvalStatus}
            </Badge>
          </dd>
        </div>
      </dl>

      {entry.note ? (
        <div>
          <h3 className="text-muted-foreground text-xs">Note</h3>
          <p className="mt-1 text-sm whitespace-pre-wrap">{entry.note}</p>
        </div>
      ) : null}

      <div>
        <h3 className="text-muted-foreground text-xs">History</h3>
        {history.length === 0 ? (
          <p className="mt-1 text-sm">No changes yet.</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-2">
            {history.map((event) => (
              <li key={event.id} className="text-sm">
                <span className="font-medium">
                  {personLabel(actorLabels, event.actorUserId, 'Unknown member')}
                </span>{' '}
                moved {event.fromStatus} to {event.toStatus}
                <span className="text-muted-foreground">
                  {' '}
                  · {formatDay(event.createdAt)}
                </span>
                {event.note ? (
                  <span className="text-muted-foreground"> · {event.note}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
