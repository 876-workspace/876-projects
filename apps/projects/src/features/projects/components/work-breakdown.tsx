'use client'

import type {
  TaskList,
  WorkBreakdown,
  WorkBreakdownIssue,
  WorkBreakdownTaskList,
} from '@876/projects/contracts'
import type { ClientAppError } from '@876/core/client'
import { ChevronDown, ChevronUp, Pencil } from '@876/ui/icons'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { formatDate } from '@876/projects-ui/format-date'
import { taskListsClient } from '@/lib/client'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type Props = {
  breakdown: WorkBreakdown
  ownerLabels: Readonly<Record<string, string>>
  canEdit: boolean
}

type BreakdownGroup = {
  key: string
  label: string
  taskLists: WorkBreakdownTaskList[]
  unlistedIssues: WorkBreakdownIssue[]
}

function groupGroups(breakdown: WorkBreakdown): BreakdownGroup[] {
  return [
    ...breakdown.milestones.map((milestone) => ({
      key: milestone.milestone.id,
      label: milestone.milestone.name,
      taskLists: milestone.taskLists,
      unlistedIssues: milestone.unlistedIssues,
    })),
    {
      key: 'no-milestone',
      label: 'No milestone',
      taskLists: breakdown.ungroupedTaskLists,
      unlistedIssues: [],
    },
    {
      key: 'unlisted',
      label: 'Unlisted',
      taskLists: [],
      unlistedIssues: breakdown.unlistedIssues,
    },
  ]
}

function dateRange(taskList: TaskList) {
  const start = taskList.startDate ? formatDate(taskList.startDate) : null
  const target = taskList.targetDate ? formatDate(taskList.targetDate) : null
  if (start && target) return `${start} → ${target}`
  return start ?? target
}

function issueHref(issue: WorkBreakdownIssue) {
  return `/issues/${encodeURIComponent(issue.identifier)}`
}

export function WorkBreakdown({ breakdown, ownerLabels, canEdit }: Props) {
  const router = useRouter()
  const [groups, setGroups] = useState(() => groupGroups(breakdown))
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)

  const hasContent = useMemo(
    () =>
      groups.some(
        (group) => group.taskLists.length > 0 || group.unlistedIssues.length > 0
      ),
    [groups]
  )
  const hasTaskListStructure = groups.some((group) =>
    group.taskLists.some((item) => item.issues.length > 0)
  )

  async function move(groupKey: string, index: number, direction: -1 | 1) {
    const group = groups.find((candidate) => candidate.key === groupKey)
    if (!group) return
    const target = index + direction
    const moved = group.taskLists[index]
    if (!moved || target < 0 || target >= group.taskLists.length) return

    const nextLists = [...group.taskLists]
    nextLists.splice(index, 1)
    nextLists.splice(target, 0, moved)
    const previous = groups
    setError(null)
    setGroups(
      groups.map((candidate) =>
        candidate.key === groupKey
          ? { ...candidate, taskLists: nextLists }
          : candidate
      )
    )

    const result = await taskListsClient.reorder(
      breakdown.projectId,
      nextLists.map((item) => item.taskList.id)
    )
    if (result.error || !result.data) {
      setGroups(previous)
      setError(
        result.error ?? {
          code: 'projects/task-list-reorder-failed',
          message: 'The task list order could not be saved.',
        }
      )
      return
    }

    router.refresh()
  }

  async function toggleArchived(taskList: TaskList) {
    setPendingId(taskList.id)
    setError(null)
    const result = taskList.archivedAt
      ? await taskListsClient.restore(taskList.id)
      : await taskListsClient.archive(taskList.id)
    setPendingId(null)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/task-list-archive-failed',
          message: 'The task list could not be updated.',
        }
      )
      return
    }

    router.refresh()
  }

  return (
    <>
      {hasTaskListStructure ? (
        <ProjectsSection
          data-testid="mobile-work-breakdown"
          className="sm:hidden"
        >
          <ProjectsSectionHeader title="Work breakdown" />
          <ProjectsCard>
            {groups.map((group) => {
              if (
                group.taskLists.length === 0 &&
                group.unlistedIssues.length === 0
              )
                return null

              return (
                <div key={group.key} className="flex flex-col gap-3">
                  <h3 className="text-fg text-[13px] font-medium">
                    {group.label}
                  </h3>
                  {group.taskLists.map((item) => (
                    <div key={item.taskList.id} className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-fg text-[14px] font-medium">
                          {item.taskList.name}
                        </span>
                        {item.taskList.archivedAt ? (
                          <StatusDot tone="neutral">Archived</StatusDot>
                        ) : null}
                      </div>
                      {item.issues.length > 0 ? (
                        <ul className="border-line divide-line divide-y border-y">
                          {item.issues.map((issue) => (
                            <li key={issue.id}>
                              <Link
                                href={issueHref(issue)}
                                className="focus-visible:outline-info flex gap-2 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                              >
                                <span className="text-fg-muted shrink-0 font-mono text-[11.5px]">
                                  {issue.identifier}
                                </span>{' '}
                                <span className="text-fg line-clamp-2 text-[13px] leading-5">
                                  {issue.title}
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                  {group.unlistedIssues.length > 0 ? (
                    <ul className="border-line divide-line divide-y border-y">
                      {group.unlistedIssues.map((issue) => (
                        <li key={issue.id}>
                          <Link
                            href={issueHref(issue)}
                            className="focus-visible:outline-info flex gap-2 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                          >
                            <span className="text-fg-muted shrink-0 font-mono text-[11.5px]">
                              {issue.identifier}
                            </span>{' '}
                            <span className="text-fg line-clamp-2 text-[13px] leading-5">
                              {issue.title}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              )
            })}
          </ProjectsCard>
        </ProjectsSection>
      ) : null}

      <ProjectsSection
        data-testid="desktop-work-breakdown"
        className="max-sm:hidden"
      >
        <ProjectsSectionHeader title="Work breakdown" />
        <ProjectsCard>
          {error ? (
            <ProjectsNotice
              title="The work breakdown could not be updated"
              description={error.message}
            />
          ) : null}

          {!hasContent ? (
            <p className="text-fg-muted text-[12.5px]">
              No task lists or work items yet.
            </p>
          ) : null}

          {groups.map((group) => {
            if (
              group.taskLists.length === 0 &&
              group.unlistedIssues.length === 0
            )
              return null

            return (
              <div key={group.key} className="flex flex-col gap-2">
                <h3 className="text-fg text-[13px] font-medium">
                  {group.label}
                </h3>

                {group.taskLists.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {group.taskLists.map((item, index) => (
                      <li
                        key={item.taskList.id}
                        className="border-line rounded-[14px] border px-4 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-fg text-[12.5px] font-medium">
                                {item.taskList.name}
                              </span>
                              {item.taskList.archivedAt ? (
                                <StatusDot tone="neutral">Archived</StatusDot>
                              ) : null}
                            </div>
                            <div className="text-fg-muted mt-0.5 text-[11.5px]">
                              {[
                                item.taskList.ownerUserId
                                  ? (ownerLabels[item.taskList.ownerUserId] ??
                                    item.taskList.ownerUserId)
                                  : null,
                                dateRange(item.taskList),
                                `${item.taskList.progress.completed}/${item.taskList.progress.total} complete`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>

                          {canEdit ? (
                            <div className="flex items-center gap-1.5">
                              <ProjectsButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                aria-label={`Move ${item.taskList.name} up`}
                                disabled={index === 0}
                                onClick={() => move(group.key, index, -1)}
                              >
                                <ChevronUp className="size-4" />
                              </ProjectsButton>
                              <ProjectsButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                aria-label={`Move ${item.taskList.name} down`}
                                disabled={index === group.taskLists.length - 1}
                                onClick={() => move(group.key, index, 1)}
                              >
                                <ChevronDown className="size-4" />
                              </ProjectsButton>
                              <ProjectsButton
                                variant="secondary"
                                size="sm"
                                href={`/task-lists/${encodeURIComponent(item.taskList.id)}/edit`}
                              >
                                <Pencil className="size-3.5" />
                                Edit
                              </ProjectsButton>
                              <ProjectsButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => toggleArchived(item.taskList)}
                                disabled={pendingId === item.taskList.id}
                              >
                                {item.taskList.archivedAt
                                  ? 'Restore'
                                  : 'Archive'}
                              </ProjectsButton>
                            </div>
                          ) : null}
                        </div>

                        {item.issues.length > 0 ? (
                          <ul className="mt-2 flex flex-col gap-1">
                            {item.issues.map((issue) => (
                              <li key={issue.id}>
                                <Link
                                  href={issueHref(issue)}
                                  className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                                >
                                  {issue.identifier} — {issue.title}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}

                {group.unlistedIssues.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {group.unlistedIssues.map((issue) => (
                      <li key={issue.id}>
                        <Link
                          href={issueHref(issue)}
                          className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {issue.identifier} — {issue.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )
          })}
        </ProjectsCard>
      </ProjectsSection>
    </>
  )
}
