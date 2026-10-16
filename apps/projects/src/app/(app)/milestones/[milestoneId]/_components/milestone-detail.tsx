import Link from 'next/link'
import type {
  Issue,
  MilestoneCustomField,
  MilestoneCustomFieldValue,
  MilestoneDetail,
  MilestoneEvent,
  MilestoneSummary,
  MilestonePlanning,
  MilestoneIssueSummary,
} from '@876/projects/contracts'
import { formatDate } from '@876/projects-ui/format-date'
import type { ReactNode } from 'react'

import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'
import { termLabel } from '@876/projects/vocabulary'
import { HatchBar } from '@/design-system/data/hatch-bar'
import { StatusDot } from '@/design-system/data/status-dot'
import { CheckCircle, Minus } from '@876/ui/icons'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { IssueHeader } from '@/app/(app)/issues/[issueRef]/_components/issue-header'
import { IssueOverview } from '@/app/(app)/issues/[issueRef]/_components/issue-overview'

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

export function MilestoneDetailView({
  milestone,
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
  milestone: MilestoneDetail
  previewIssue?: Issue | null
  projectName: string
  projectKey: string
  summary: MilestoneSummary | null
  issues: readonly MilestoneIssueSummary[]
  planning: MilestonePlanning | null
  events: readonly MilestoneEvent[]
  fields: readonly MilestoneCustomField[]
  fieldValues: readonly MilestoneCustomFieldValue[]
  ownerLabels: Readonly<Record<string, string>>
  follow?: ReactNode
  visibilityToggle?: ReactNode
  cloneHref?: string
  editHref?: string
}) {
  const milestoneNoun = termLabel('milestone')
  const fieldLabels = new Map(fields.map((field) => [field.id, field.label]))
  const owner = milestone.ownerUserId
    ? (ownerLabels[milestone.ownerUserId] ?? milestone.ownerUserId)
    : 'Unassigned'

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header>
        <p className="projects-eyebrow">
          <Link href="/milestones" className="hover:text-fg">
            Milestones
          </Link>
          {' / '}
          <span className="font-mono">
            {projectKey} · {milestone.key}
          </span>
        </p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-[1_1_24rem]">
            <h1 className="projects-page-title">{milestone.name}</h1>
            {milestone.summary ? (
              <p className="text-fg mt-1.5 max-w-3xl text-[13px] leading-6">
                {milestone.summary}
              </p>
            ) : null}
            {milestone.description ? (
              <p className="projects-page-description mt-1.5 max-w-3xl">
                {milestone.description}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {follow}
            {visibilityToggle}
            <StatusDot tone={statusTone(milestone.status)}>
              {milestone.status === 'completed'
                ? 'Completed'
                : milestone.status === 'canceled'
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
          <ProjectsSection aria-label={`${milestoneNoun} progress`}>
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
                label={`${milestoneNoun} progress`}
              />
            </ProjectsCard>
          </ProjectsSection>

          <ProjectsSection aria-labelledby="milestone-issues">
            <ProjectsSectionHeader
              id="milestone-issues"
              title={`Issues (${summary?.issueCount ?? issues.length})`}
            />
            <ProjectsCard>
              {issues.length === 0 ? (
                <p className="text-fg-muted text-[12.5px]">
                  No issues are assigned to this {milestoneNoun.toLowerCase()}{' '}
                  yet.
                </p>
              ) : (
                <ul className="divide-line divide-y">
                  {issues.map((issue) => (
                    <li key={issue.id} className="py-2.5">
                      <Link
                        href={`/milestones/${encodeURIComponent(milestone.id)}?issue=${encodeURIComponent(issue.identifier)}`}
                        className="text-fg text-[12.5px] font-medium hover:underline"
                      >
                        <span className="text-fg-muted mr-2 font-mono text-[11px]">
                          {issue.identifier}
                        </span>
                        {issue.title}
                      </Link>
                      <Link
                        href={`/issues/${encodeURIComponent(issue.identifier)}`}
                        className="text-fg-muted ml-2 text-[11px] hover:underline"
                      >
                        Open full issue
                      </Link>
                      {issue.summary ? (
                        <p className="text-fg-muted mt-1 text-[12px]">
                          {issue.summary}
                        </p>
                      ) : null}
                      <p className="text-fg-muted mt-1 text-[11.5px]">
                        {issue.typeName ? `${issue.typeName} · ` : ''}
                        {issue.stateName ?? issue.status}
                        {issue.assigneeUserId
                          ? ` · ${ownerLabels[issue.assigneeUserId] ?? issue.assigneeUserId}`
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
            <ProjectsSection aria-label="Milestone and exit criteria">
              <ProjectsSectionHeader title="Milestone and exit criteria" />
              <ProjectsCard>
                {planning.sections.map((section) => (
                  <details
                    key={section.id}
                    className="border-line border-t py-2.5"
                  >
                    <summary className="text-fg cursor-pointer text-[12.5px] font-medium">
                      {section.title}
                    </summary>
                    <p className="text-fg-muted mt-2 text-[12px] whitespace-pre-wrap">
                      {section.bodyMarkdown}
                    </p>
                  </details>
                ))}
                {planning.exitCriteria.length > 0 ? (
                  <ul className="mt-2 space-y-2">
                    {planning.exitCriteria.map((criterion) => (
                      <li
                        key={criterion.id}
                        className="text-fg flex items-center gap-2 text-[12px]"
                      >
                        {criterion.status === 'passed' ? (
                          <CheckCircle
                            aria-label="Passed"
                            className="text-good size-4 shrink-0"
                          />
                        ) : (
                          <Minus
                            aria-label={criterion.status}
                            className="text-fg-subtle size-4 shrink-0"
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
              </ProjectsCard>
            </ProjectsSection>
          ) : null}

          <ProjectsSection aria-label="Activity">
            <ProjectsSectionHeader title="Activity" />
            <ProjectsCard>
              {events.length === 0 ? (
                <p className="text-fg-muted text-[12.5px]">No activity yet.</p>
              ) : (
                <ol
                  aria-label={`${milestoneNoun} activity`}
                  className="border-line border-l"
                >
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

        <ProjectsSection aria-label={`${milestoneNoun} details`}>
          <ProjectsSectionHeader title="Details" />
          <FactRail>
            <dl>
              <FactRow label="Project">{projectName}</FactRow>
              <FactRow label="Owner">{owner}</FactRow>
              <FactRow label="Start">{formatDate(milestone.startDate)}</FactRow>
              <FactRow label="Target">
                {formatDate(milestone.targetDate)}
              </FactRow>
              <FactRow label="Order">{String(milestone.position)}</FactRow>
              <FactRow label="Updated">
                {formatDate(milestone.updatedAt)}
              </FactRow>
            </dl>
          </FactRail>
        </ProjectsSection>
      </div>
      {previewIssue ? (
        <aside
          role="complementary"
          aria-labelledby="milestone-issue-preview-title"
          className="border-line bg-surface fixed inset-0 z-40 overflow-y-auto border-l p-4 shadow-xl sm:inset-y-0 sm:left-auto sm:w-[min(32rem,90vw)] sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="milestone-issue-preview-title" className="projects-eyebrow">
              Issue preview
            </h2>
            <Link
              href={`/milestones/${encodeURIComponent(milestone.id)}`}
              className="text-fg-muted hover:text-fg rounded px-2 py-1 text-sm"
              aria-label="Close issue preview"
            >
              Close
            </Link>
          </div>
          {!issues.some((issue) => issue.id === previewIssue.id) ? (
            <p className="text-fg-muted mb-4 text-sm">
              This issue is not in this milestone.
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
