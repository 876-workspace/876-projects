import type {
  GoalCustomField,
  GoalCustomFieldValue,
  GoalDetail,
  GoalEvent,
  GoalSummary,
  Project,
} from '@876/projects/contracts'
import { Badge } from '@/components/ui/components/badge'
import { buttonVariants } from '@/components/ui/components/button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import {
  DetailCardFact,
  DetailCardFacts,
  DetailCardSection,
} from '@/components/ui/components/detail-card'
import { Calendar, Folder, Pencil, User } from '@/components/ui/icons'
import Link from 'next/link'

import { formatDate } from './format-date.js'

export type GoalDetailProps = {
  goal: GoalDetail
  project: Project | null
  summary: GoalSummary | null
  events?: readonly GoalEvent[]
  fields?: readonly GoalCustomField[]
  fieldValues?: readonly GoalCustomFieldValue[]
  ownerLabels?: Readonly<Record<string, string>>
  editHref?: string
  cloneHref?: string
}

function statusBadge(status: string) {
  if (status === 'completed') return <Badge variant="success">Completed</Badge>
  if (status === 'canceled') return <Badge variant="secondary">Canceled</Badge>
  return <Badge variant="info">Open</Badge>
}

export function GoalChildList({
  childGoals,
}: {
  childGoals: GoalSummary['childGoals']
}) {
  if (childGoals.length === 0) return null

  return (
    <ProjectsSection aria-label="Child Goals">
      <ProjectsSectionHeader title="Child Goals" />
      <ProjectsCard>
        <ul className="divide-line divide-y">
          {childGoals.map((child) => (
            <li
              key={child.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
            >
              <Link
                href={`/goals/${encodeURIComponent(child.id)}`}
                className="font-medium hover:underline"
              >
                {child.name}
              </Link>
              <div className="flex items-center gap-2">
                {statusBadge(child.status)}
                <span className="tabular-nums">
                  {`${child.progress.completedIssueCount} of ${child.progress.issueCount} issues complete · ${child.progress.progressPercent}%`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </ProjectsCard>
    </ProjectsSection>
  )
}

function valueText(value: GoalCustomFieldValue['value']) {
  if (value === null || value === '') return 'Not set'
  if (Array.isArray(value))
    return value.length > 0 ? value.join(', ') : 'Not set'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

export function GoalDetail({
  goal,
  project,
  summary,
  events = [],
  fields = [],
  fieldValues = [],
  ownerLabels = {},
  editHref,
  cloneHref,
}: GoalDetailProps) {
  const fieldLabels = new Map(fields.map((field) => [field.id, field.label]))
  const owner = goal.ownerUserId
    ? (ownerLabels[goal.ownerUserId] ?? goal.ownerUserId)
    : 'Unassigned'

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="max-w-full min-w-0 border-b border-[var(--876-surface-border)] pb-5 sm:border-b-0 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <span className="bg-primary/10 text-primary border-primary/15 flex size-12 shrink-0 items-center justify-center rounded-xl border">
              <Folder aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <div className="text-muted-foreground font-mono text-xs">
                {project?.key ?? 'PROJECT'} · {goal.key}
              </div>
              <h1 className="text-foreground min-w-0 text-xl font-semibold tracking-tight [overflow-wrap:anywhere] break-words sm:text-2xl">
                {goal.name}
              </h1>
              {goal.summary ? (
                <p className="text-foreground max-w-full text-sm leading-6 [overflow-wrap:anywhere] break-words sm:max-w-3xl">
                  {goal.summary}
                </p>
              ) : null}
              {goal.description ? (
                <p className="text-muted-foreground max-w-full text-sm leading-6 [overflow-wrap:anywhere] break-words sm:max-w-3xl">
                  {goal.description}
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {statusBadge(goal.status)}
            {cloneHref ? (
              <Link
                href={cloneHref}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Clone
              </Link>
            ) : null}
            {editHref ? (
              <Link
                href={editHref}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <Pencil aria-hidden="true" className="size-4" />
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
          <section className="border-b border-[var(--876-surface-border)] py-4 sm:border-0 sm:p-6">
            <DetailCardSection title="Progress">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4 text-sm">
                  <span>
                    {summary
                      ? `${summary.completedIssueCount} of ${summary.issueCount} work items completed`
                      : 'Progress unavailable'}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {summary ? `${summary.progressPercent}%` : '—'}
                  </span>
                </div>
                <div className="bg-muted h-2 overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full rounded-full"
                    style={{ width: `${summary?.progressPercent ?? 0}%` }}
                  />
                </div>
              </div>
            </DetailCardSection>
          </section>

          {summary ? <GoalChildList childGoals={summary.childGoals} /> : null}

          {fieldValues.length > 0 ? (
            <section className="border-b border-[var(--876-surface-border)] py-4 sm:border-0 sm:p-6">
              <DetailCardSection title="Custom fields">
                <DetailCardFacts>
                  {fieldValues.map((value) => (
                    <DetailCardFact
                      key={value.id}
                      label={fieldLabels.get(value.fieldId) ?? value.fieldKey}
                      value={valueText(value.value)}
                    />
                  ))}
                </DetailCardFacts>
              </DetailCardSection>
            </section>
          ) : null}

          <section className="border-b border-[var(--876-surface-border)] py-4 sm:border-0 sm:p-6">
            <DetailCardSection title="Activity">
              {events.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No activity yet.
                </p>
              ) : (
                <ol className="border-border/70 space-y-0 border-l">
                  {events.map((event) => (
                    <li key={event.id} className="relative pb-5 pl-5 last:pb-0">
                      <span className="bg-primary border-background absolute top-1.5 -left-1.5 size-3 rounded-full border-2" />
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">
                          {event.actorUserId
                            ? (ownerLabels[event.actorUserId] ??
                              event.actorUserId)
                            : 'System'}
                        </span>
                        <span className="text-muted-foreground">
                          {event.type.replaceAll('-', ' ')}
                        </span>
                        {event.fromValue || event.toValue ? (
                          <span className="text-muted-foreground">
                            {event.fromValue ?? '—'} → {event.toValue ?? '—'}
                          </span>
                        ) : null}
                      </div>
                      <time className="text-muted-foreground mt-1 block text-xs">
                        {formatDate(event.createdAt)}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </DetailCardSection>
          </section>
        </div>

        <aside className="h-fit border-t border-[var(--876-surface-border)] pt-4 lg:sticky lg:top-24 lg:border-0 lg:p-5 lg:pt-0">
          <DetailCardSection title="Details">
            <DetailCardFacts className="grid-cols-1">
              <DetailCardFact
                label="Project"
                value={project?.name ?? goal.projectId}
              />
              <DetailCardFact
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <User aria-hidden="true" className="size-3.5" /> Owner
                  </span>
                }
                value={owner}
              />
              <DetailCardFact
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar aria-hidden="true" className="size-3.5" /> Start
                  </span>
                }
                value={formatDate(goal.startDate)}
              />
              <DetailCardFact
                label="Target"
                value={formatDate(goal.targetDate)}
              />
              <DetailCardFact
                label="Order"
                value={String(goal.position)}
              />
              <DetailCardFact
                label="Updated"
                value={formatDate(goal.updatedAt)}
              />
            </DetailCardFacts>
          </DetailCardSection>
        </aside>
      </div>
    </div>
  )
}
