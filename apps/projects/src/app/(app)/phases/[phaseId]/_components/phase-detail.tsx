import Link from 'next/link'
import type {
  MilestoneCustomField,
  MilestoneCustomFieldValue,
  MilestoneDetail,
  MilestoneEvent,
  MilestoneSummary,
} from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'
import type { ReactNode } from 'react'

import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

function statusTone(status: string): 'positive' | 'neutral' | 'info' {
  if (status === 'completed') return 'positive'
  if (status === 'canceled') return 'neutral'
  return 'info'
}

function valueText(value: MilestoneCustomFieldValue['value']): string {
  if (value === null || value === '') return 'Not set'
  if (Array.isArray(value))
    return value.length > 0 ? value.join(', ') : 'Not set'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

export function PhaseDetailView({
  phase,
  projectName,
  projectKey,
  summary,
  events,
  fields,
  fieldValues,
  ownerLabels,
  follow,
  visibilityToggle,
  cloneHref,
  editHref,
}: {
  phase: MilestoneDetail
  projectName: string
  projectKey: string
  summary: MilestoneSummary | null
  events: readonly MilestoneEvent[]
  fields: readonly MilestoneCustomField[]
  fieldValues: readonly MilestoneCustomFieldValue[]
  ownerLabels: Readonly<Record<string, string>>
  follow?: ReactNode
  visibilityToggle?: ReactNode
  cloneHref?: string
  editHref?: string
}) {
  const fieldLabels = new Map(fields.map((field) => [field.id, field.label]))
  const owner = phase.ownerUserId
    ? (ownerLabels[phase.ownerUserId] ?? phase.ownerUserId)
    : 'Unassigned'

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header>
        <p className="projects-eyebrow">
          <Link href="/phases" className="hover:text-fg">
            Phases
          </Link>
          {' / '}
          <span className="font-mono">
            {projectKey} · {phase.key}
          </span>
        </p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-[1_1_24rem]">
            <h1 className="projects-page-title">{phase.name}</h1>
            {phase.description ? (
              <p className="projects-page-description mt-1.5 max-w-3xl">
                {phase.description}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {follow}
            {visibilityToggle}
            <StatusDot tone={statusTone(phase.status)}>
              {phase.status === 'completed'
                ? 'Completed'
                : phase.status === 'canceled'
                  ? 'Canceled'
                  : 'Open'}
            </StatusDot>
            {cloneHref ? (
              <ProjectsButton variant="secondary" href={cloneHref}>
                Clone
              </ProjectsButton>
            ) : null}
            {editHref ? (
              <ProjectsButton variant="secondary" href={editHref}>
                Edit
              </ProjectsButton>
            ) : null}
          </div>
        </div>
      </header>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-6">
          <section
            aria-label="Phase progress"
            className="border-line border-b pb-5"
          >
            <h2 className="text-fg mb-2 text-[13.5px] font-medium">Progress</h2>
            <div className="flex items-center justify-between gap-4 text-[12.5px]">
              <span className="text-fg-muted">
                {summary
                  ? `${summary.completedIssueCount} of ${summary.issueCount} work items completed`
                  : 'Progress unavailable'}
              </span>
              <span className="text-fg font-medium tabular-nums">
                {summary ? `${summary.progressPercent}%` : '—'}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Phase progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={summary?.progressPercent ?? 0}
              className="bg-surface-2 mt-2 h-1.5 overflow-hidden rounded-full"
            >
              <div
                className="bg-good h-full rounded-full"
                style={{ width: `${summary?.progressPercent ?? 0}%` }}
              />
            </div>
          </section>

          {fieldValues.length > 0 ? (
            <section
              aria-label="Custom fields"
              className="border-line border-b pb-5"
            >
              <h2 className="text-fg mb-2 text-[13.5px] font-medium">
                Custom fields
              </h2>
              <dl>
                {fieldValues.map((value) => (
                  <div
                    key={value.id}
                    className="border-line flex items-center justify-between gap-4 border-t py-2 text-[12.5px] first:border-t-0 first:pt-0 last:pb-0"
                  >
                    <dt className="text-fg-muted">
                      {fieldLabels.get(value.fieldId) ?? value.fieldKey}
                    </dt>
                    <dd className="text-fg text-right">
                      {valueText(value.value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <section aria-label="Activity">
            <h2 className="text-fg mb-3 text-[13.5px] font-medium">Activity</h2>
            {events.length === 0 ? (
              <p className="text-fg-muted text-[12.5px]">No activity yet.</p>
            ) : (
              <ol aria-label="Phase activity" className="border-line border-l">
                {events.map((event) => (
                  <li
                    key={event.id}
                    className="relative pb-5 pl-5 text-[12.5px] last:pb-0"
                  >
                    <span className="bg-fg-subtle absolute top-1.5 -left-[3px] size-1.5 rounded-full" />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-fg font-medium">
                        {event.actorUserId
                          ? (ownerLabels[event.actorUserId] ??
                            event.actorUserId)
                          : 'System'}
                      </span>
                      <span className="text-fg-muted">
                        {event.type.replaceAll('-', ' ')}
                      </span>
                      {event.fromValue || event.toValue ? (
                        <span className="text-fg-muted">
                          {event.fromValue ?? '—'} → {event.toValue ?? '—'}
                        </span>
                      ) : null}
                    </div>
                    <time
                      className="text-fg-muted mt-1 block text-[11.5px]"
                      dateTime={new Date(event.createdAt * 1000).toISOString()}
                    >
                      {formatDate(event.createdAt)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <section aria-label="Phase details">
          <h2 className="text-fg-muted mb-2 px-1 text-[11px] font-medium">
            Details
          </h2>
          <FactRail>
            <dl>
              <FactRow label="Project">{projectName}</FactRow>
              <FactRow label="Owner">{owner}</FactRow>
              <FactRow label="Start">{formatDate(phase.startDate)}</FactRow>
              <FactRow label="Target">{formatDate(phase.targetDate)}</FactRow>
              <FactRow label="Order">{String(phase.position)}</FactRow>
              <FactRow label="Updated">{formatDate(phase.updatedAt)}</FactRow>
            </dl>
          </FactRail>
        </section>
      </div>
    </div>
  )
}
