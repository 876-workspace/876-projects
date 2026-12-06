import Link from 'next/link'
import type {
  Goal,
  Issue,
  GoalCustomField,
  GoalCustomFieldValue,
  GoalDetail,
  GoalEvent,
  GoalSummary,
  GoalPlanning,
  GoalIssueSummary,
} from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import type { HeadlineMetrics } from '@/features/projects/headline-metrics'
import {
  NextIssuesTile,
  type NextIssuesState,
} from '@/features/projects/components/next-issues-tile'
import {
  GoalAttentionTile,
  GoalChildGoalsTile,
  GoalHeadlineGrid,
  GoalProgressTile,
  GoalTargetTile,
} from './goal-insights'
import type { ReactNode } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { GOAL_SINGULAR } from '@/lib/goal-term'
import { Badge } from '@/design-system/primitives/badge'
import { CheckCircle, FlagIcon, Minus } from '@/components/ui/icons'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { IssueHeader } from '@/app/(app)/issues/[issueRef]/_components/issue-header'
import { IssueOverview } from '@/app/(app)/issues/[issueRef]/_components/issue-overview'
import { personLabel } from '@/lib/people/display'
import { buttonVariants } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'

function statusTone(status: string): 'positive' | 'neutral' | 'info' {
  if (status === 'completed') return 'positive'
  if (status === 'canceled') return 'neutral'
  return 'info'
}

function valueText(value: GoalCustomFieldValue['value']): string {
  if (value === null || value === '') return 'Not set'
  if (Array.isArray(value))
    return value.length > 0 ? value.join(', ') : 'Not set'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

export function GoalDetailView({
  goal,
  previewIssue,
  projectName,
  projectKey,
  summary,
  issues,
  planning,
  metrics,
  nextIssues,
  childGoalRecords,
  now,
  events,
  fields,
  fieldValues,
  ownerLabels,
  follow,
  visibilityToggle,
  cloneHref,
  editHref,
  aiUsage,
}: {
  goal: GoalDetail
  previewIssue?: Issue | null
  projectName: string
  projectKey: string
  summary: GoalSummary | null
  issues: readonly GoalIssueSummary[]
  planning: GoalPlanning | null
  metrics: HeadlineMetrics
  nextIssues?: NextIssuesState
  childGoalRecords: readonly Goal[] | null
  now: number
  events: readonly GoalEvent[]
  fields: readonly GoalCustomField[]
  fieldValues: readonly GoalCustomFieldValue[]
  ownerLabels: Readonly<Record<string, string>>
  follow?: ReactNode
  visibilityToggle?: ReactNode
  cloneHref?: string
  editHref?: string
  aiUsage?: ReactNode
}) {
  const goalNoun = GOAL_SINGULAR
  const fieldLabels = new Map(fields.map((field) => [field.id, field.label]))
  const owner = personLabel(ownerLabels, goal.ownerUserId, 'Unassigned')
  const directIssueCount = summary
    ? summary.issueCount -
      summary.childGoals.reduce(
        (total, child) => total + child.progress.issueCount,
        0
      )
    : issues.length

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="blue" variant="solid" size="xl">
            <FlagIcon aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <>
            <Link href="/goals" className="hover:text-fg">
              Goals
            </Link>
            {' / '}
            <span className="font-mono">
              {projectKey} · {goal.key}
            </span>
          </>
        }
        title={goal.name}
        status={
          <Badge tone={statusTone(goal.status)}>
            {goal.status === 'completed'
              ? 'Completed'
              : goal.status === 'canceled'
                ? 'Canceled'
                : 'Open'}
          </Badge>
        }
        description={
          goal.summary || goal.description ? (
            <div className="space-y-1.5">
              {goal.summary ? (
                <p className="text-fg text-small leading-6">{goal.summary}</p>
              ) : null}
              {goal.description ? (
                <p className="text-body text-fg-muted">{goal.description}</p>
              ) : null}
            </div>
          ) : undefined
        }
        actions={
          follow || visibilityToggle || cloneHref || editHref ? (
            <>
              {follow}
              {visibilityToggle}
              {cloneHref ? (
                <Link
                  href={cloneHref}
                  className={buttonVariants({ variant: 'secondary' })}
                >
                  Clone
                </Link>
              ) : null}
              {editHref ? (
                <Link
                  href={editHref}
                  className={buttonVariants({ variant: 'secondary' })}
                >
                  Edit
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      />

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          <GoalProgressTile goal={goal} summary={summary} now={now} />
          <GoalHeadlineGrid goal={goal} metrics={metrics} now={now} />
          {aiUsage}
          <GoalTargetTile goal={goal} now={now} />
          <GoalAttentionTile
            goal={goal}
            metrics={metrics}
            childGoals={childGoalRecords}
            now={now}
          />
          {nextIssues ? <NextIssuesTile state={nextIssues} /> : null}
          {summary ? (
            <GoalChildGoalsTile childGoals={summary.childGoals} />
          ) : null}

          <Section aria-labelledby="goal-issues">
            <SectionHeader
              id="goal-issues"
              title={`Issues (${directIssueCount})`}
            />
            <Card>
              <CardContent>
                {issues.length === 0 ? (
                  <p className="text-fg-muted text-small">
                    No issues are assigned to this {goalNoun.toLowerCase()} yet.
                  </p>
                ) : (
                  <ul className="divide-line divide-y">
                    {issues.map((issue) => (
                      <li key={issue.id} className="py-2.5">
                        <Link
                          href={`/goals/${encodeURIComponent(goal.id)}?issue=${encodeURIComponent(issue.identifier)}`}
                          className="text-fg text-small font-medium hover:underline"
                        >
                          <span className="text-fg-muted text-caption mr-2 font-mono">
                            {issue.identifier}
                          </span>
                          {issue.title}
                        </Link>
                        <Link
                          href={`/issues/${encodeURIComponent(issue.identifier)}`}
                          className="text-fg-muted text-caption ml-2 hover:underline"
                        >
                          Open full issue
                        </Link>
                        {issue.summary ? (
                          <p className="text-fg-muted text-caption mt-1">
                            {issue.summary}
                          </p>
                        ) : null}
                        <p className="text-fg-muted text-caption mt-1">
                          {issue.typeName ? `${issue.typeName} · ` : ''}
                          {issue.stateName ?? issue.status}
                          {issue.assigneeUserId
                            ? ` · ${personLabel(ownerLabels, issue.assigneeUserId, 'Unassigned')}`
                            : ''}
                          {issue.subIssueCount > 0
                            ? ` · ${issue.subIssueCount} child issues`
                            : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </Section>

          {planning &&
          (planning.sections.length > 0 || planning.exitCriteria.length > 0) ? (
            <Section aria-label="Goal and exit criteria">
              <SectionHeader title="Goal and exit criteria" />
              <Card>
                <CardContent>
                  {planning.sections.map((section) => (
                    <details
                      key={section.id}
                      className="border-line border-t py-2.5"
                    >
                      <summary className="text-fg text-small cursor-pointer font-medium">
                        {section.title}
                      </summary>
                      <p className="text-fg-muted text-caption mt-2 whitespace-pre-wrap">
                        {section.bodyMarkdown}
                      </p>
                    </details>
                  ))}
                  {planning.exitCriteria.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {planning.exitCriteria.map((criterion) => (
                        <li
                          key={criterion.id}
                          className="text-fg text-caption flex items-center gap-2"
                        >
                          {criterion.status === 'passed' ? (
                            <CheckCircle
                              aria-label="Passed"
                              className="text-good size-4 shrink-0"
                            />
                          ) : (
                            <Minus
                              aria-label={criterion.status}
                              className="text-fg-muted size-4 shrink-0"
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            {criterion.description}
                          </span>
                          <Badge
                            variant="dot"
                            tone={
                              criterion.status === 'passed'
                                ? 'positive'
                                : 'neutral'
                            }
                          >
                            {criterion.status}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </CardContent>
              </Card>
            </Section>
          ) : null}

          {fieldValues.length > 0 ? (
            <Section aria-label="Custom fields">
              <SectionHeader title="Custom fields" />
              <Card>
                <CardContent>
                  <dl>
                    {fieldValues.map((value) => (
                      <div
                        key={value.id}
                        className="border-line text-small flex items-center justify-between gap-4 border-t py-2 first:border-t-0 first:pt-0 last:pb-0"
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
                </CardContent>
              </Card>
            </Section>
          ) : null}

          <Section aria-label="Activity">
            <SectionHeader title="Activity" />
            <Card>
              <CardContent>
                {events.length === 0 ? (
                  <p className="text-fg-muted text-small">No activity yet.</p>
                ) : (
                  <ol
                    aria-label={`${goalNoun} activity`}
                    className="border-line border-l"
                  >
                    {events.map((event) => (
                      <li
                        key={event.id}
                        className="text-small relative pb-5 pl-5 last:pb-0"
                      >
                        <span className="bg-fg-muted absolute top-1.5 -left-[3px] size-1.5 rounded-full" />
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
                          className="text-fg-muted text-caption mt-1 block"
                          dateTime={new Date(
                            event.createdAt * 1000
                          ).toISOString()}
                        >
                          {formatDate(event.createdAt)}
                        </time>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </Section>
        </div>

        <Section aria-label={`${goalNoun} details`}>
          <SectionHeader title="Details" />
          <aside className="min-w-0 lg:sticky lg:top-6 lg:w-[300px] lg:shrink-0 lg:self-start">
            <Card className="py-2">
              <CardContent>
                <FactList>
                  <FactRow label="Project" value={projectName} />
                  <FactRow label="Owner" value={owner} />
                  <FactRow label="Start" value={formatDate(goal.startDate)} />
                  <FactRow label="Target" value={formatDate(goal.targetDate)} />
                  <FactRow label="Order" value={String(goal.position)} />
                  <FactRow label="Updated" value={formatDate(goal.updatedAt)} />
                </FactList>
              </CardContent>
            </Card>
          </aside>
        </Section>
      </div>
      {previewIssue ? (
        <aside
          role="complementary"
          aria-labelledby="goal-issue-preview-title"
          className="border-line bg-raised fixed inset-0 z-40 overflow-y-auto border-l p-4 shadow-xl sm:inset-y-0 sm:left-auto sm:w-[min(32rem,90vw)] sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2
              id="goal-issue-preview-title"
              className="text-caption text-fg-muted"
            >
              Issue preview
            </h2>
            <Link
              href={`/goals/${encodeURIComponent(goal.id)}`}
              className="text-fg-muted hover:text-fg rounded px-2 py-1 text-sm"
              aria-label="Close issue preview"
            >
              Close
            </Link>
          </div>
          {!issues.some((issue) => issue.id === previewIssue.id) ? (
            <p className="text-fg-muted mb-4 text-sm">
              This issue is not in this goal.
            </p>
          ) : null}
          <IssueHeader issue={previewIssue} issuesHref="/issues" />
          <div className="mt-6">
            <IssueOverview issue={previewIssue} />
          </div>
          <Link
            href={`/issues/${encodeURIComponent(previewIssue.identifier)}`}
            className={cn(buttonVariants(), 'mt-6')}
          >
            Open full issue
          </Link>
        </aside>
      ) : null}
    </div>
  )
}
