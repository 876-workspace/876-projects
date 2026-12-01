import type {
  GoalCustomField,
  GoalCustomFieldValue,
  GoalDetail,
  GoalEvent,
  GoalSummary,
  Project,
} from '@876/projects/contracts'
import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { Badge } from '@/components/ui/components/badge'
import { buttonVariants } from '@/components/ui/components/button'
import { IconTile } from '@/design-system/primitives/icon-tile'
import {
  DetailCardFact,
  DetailCardFacts,
  DetailCardSection,
} from '@/components/ui/components/detail-card'
import { Calendar, Folder, Pencil, User } from '@/components/ui/icons'
import Link from 'next/link'

import { formatDate } from './format-date.js'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'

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
    <Section aria-label="Child Goals">
      <SectionHeader title="Child Goals" />
      <Card>
        <CardContent>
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
        </CardContent>
      </Card>
    </Section>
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
      <DetailHero
        responsive
        icon={
          <IconTile tone="blue" variant="solid" size="xl">
            <Folder aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <span className="font-mono">
            {project?.key ?? 'PROJECT'} · {goal.key}
          </span>
        }
        title={goal.name}
        status={statusBadge(goal.status)}
        description={
          goal.summary || goal.description ? (
            <>
              {goal.summary ? (
                <span className="text-fg block">{goal.summary}</span>
              ) : null}
              {goal.description ? (
                <span className="block">{goal.description}</span>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          cloneHref || editHref ? (
            <>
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
            </>
          ) : undefined
        }
      />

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
              <DetailCardFact label="Order" value={String(goal.position)} />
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
