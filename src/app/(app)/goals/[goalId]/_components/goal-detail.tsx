import Link from 'next/link'
import type {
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
import { GoalChildList } from '@/features/projects/goal-detail'
import type { ReactNode } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'
import { GOAL_SINGULAR } from '@/lib/goal-term'
import { HatchBar } from '@/design-system/data/hatch-bar'
import { StatusChip, StatusDot } from '@/design-system/data/status-dot'
import { CheckCircle, FlagIcon, Minus } from '@/components/ui/icons'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { IssueHeader } from '@/app/(app)/issues/[issueRef]/_components/issue-header'
import { IssueOverview } from '@/app/(app)/issues/[issueRef]/_components/issue-overview'
import { personLabel } from '@/lib/people/display'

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
  events,
  fields,
  fieldValues,
  ownerLabels,
  follow,
  visibilityToggle,
  cloneHref,
  editHref,
}: {
  goal: GoalDetail
  previewIssue?: Issue | null
  projectName: string
  projectKey: string
  summary: GoalSummary | null
  issues: readonly GoalIssueSummary[]
  planning: GoalPlanning | null
  events: readonly GoalEvent[]
  fields: readonly GoalCustomField[]
  fieldValues: readonly GoalCustomFieldValue[]
  ownerLabels: Readonly<Record<string, string>>
  follow?: ReactNode
  visibilityToggle?: ReactNode
  cloneHref?: string
  editHref?: string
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
          <StatusChip tone={statusTone(goal.status)}>
            {goal.status === 'completed'
              ? 'Completed'
              : goal.status === 'canceled'
                ? 'Canceled'
                : 'Open'}
          </StatusChip>
        }
        description={
          goal.summary || goal.description ? (
            <div className="space-y-1.5">
              {goal.summary ? (
                <p className="text-fg text-small leading-6">{goal.summary}</p>
              ) : null}
              {goal.description ? (
                <p className="projects-page-description">{goal.description}</p>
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
                <ProjectsButton variant="secondary" href={cloneHref}>
                  Clone
                </ProjectsButton>
              ) : null}
              {editHref ? (
                <ProjectsButton variant="secondary" href={editHref}>
                  Edit
                </ProjectsButton>
              ) : null}
            </>
          ) : undefined
        }
      />

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-6">
          <ProjectsSection aria-label={`${goalNoun} progress`}>
            <ProjectsSectionHeader
              title="Progress"
              detail={
                summary
                  ? `${summary.completedIssueCount} of ${summary.issueCount} issues complete · ${summary.progressPercent}%`
                  : 'Progress unavailable'
              }
            />
            <ProjectsCard>
              <HatchBar
                value={summary?.progressPercent ?? 0}
                tone={summary ? 'positive' : 'neutral'}
                label={`${goalNoun} progress`}
              />
            </ProjectsCard>
          </ProjectsSection>

          {summary ? <GoalChildList childGoals={summary.childGoals} /> : null}

          <ProjectsSection aria-labelledby="goal-issues">
            <ProjectsSectionHeader
              id="goal-issues"
              title={`Issues (${directIssueCount})`}
            />
            <ProjectsCard>
              {issues.length === 0 ? (
                <p className="text-fg-muted text-small">
                  No issues are assigned to this {goalNoun.toLowerCase()}{' '}
                  yet.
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
            </ProjectsCard>
          </ProjectsSection>

          {planning &&
          (planning.sections.length > 0 || planning.exitCriteria.length > 0) ? (
            <ProjectsSection aria-label="Goal and exit criteria">
              <ProjectsSectionHeader title="Goal and exit criteria" />
              <ProjectsCard>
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
                        <StatusDot
                          tone={
                            criterion.status === 'passed'
                              ? 'positive'
                              : 'neutral'
                          }
                        >
                          {criterion.status}
                        </StatusDot>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </ProjectsCard>
            </ProjectsSection>
          ) : null}

          {fieldValues.length > 0 ? (
            <ProjectsSection aria-label="Custom fields">
              <ProjectsSectionHeader title="Custom fields" />
              <ProjectsCard>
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
              </ProjectsCard>
            </ProjectsSection>
          ) : null}

          <ProjectsSection aria-label="Activity">
            <ProjectsSectionHeader title="Activity" />
            <ProjectsCard>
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
            </ProjectsCard>
          </ProjectsSection>
        </div>

        <ProjectsSection aria-label={`${goalNoun} details`}>
          <ProjectsSectionHeader title="Details" />
          <FactRail>
            <dl>
              <FactRow label="Project">{projectName}</FactRow>
              <FactRow label="Owner">{owner}</FactRow>
              <FactRow label="Start">{formatDate(goal.startDate)}</FactRow>
              <FactRow label="Target">
                {formatDate(goal.targetDate)}
              </FactRow>
              <FactRow label="Order">{String(goal.position)}</FactRow>
              <FactRow label="Updated">
                {formatDate(goal.updatedAt)}
              </FactRow>
            </dl>
          </FactRail>
        </ProjectsSection>
      </div>
      {previewIssue ? (
        <aside
          role="complementary"
          aria-labelledby="goal-issue-preview-title"
          className="border-line bg-raised fixed inset-0 z-40 overflow-y-auto border-l p-4 shadow-xl sm:inset-y-0 sm:left-auto sm:w-[min(32rem,90vw)] sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="goal-issue-preview-title" className="projects-eyebrow">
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
          <ProjectsButton
            className="mt-6"
            href={`/issues/${encodeURIComponent(previewIssue.identifier)}`}
          >
            Open full issue
          </ProjectsButton>
        </aside>
      ) : null}
    </div>
  )
}
