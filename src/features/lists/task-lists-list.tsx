'use client'

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { TaskListRow } from '@876/projects/contracts'
import { encodeFilterParam } from '@876/projects/views'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { useResourceViewContext } from '@/design-system/views'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import { taskListsClient } from '@/lib/client'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  DateCell,
  NONE,
  PersonCell,
  RecordName,
  StatusCell,
  workLabel,
  WorkProgressCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage, ListRowAction } from './list-types'

/** The Issues of one task list, in the project's own Issues list. */
const issuesHref = ({ id, projectId }: TaskListRow) =>
  `/projects/${encodeURIComponent(projectId)}/issues?${new URLSearchParams({
    view: 'system:all',
    filter: encodeFilterParam({
      logic: 'and',
      conditions: [{ field: 'taskList', operator: 'has-any', value: [id] }],
    }),
  })}`

/** As the list's views tell them apart; an archived list says so first. */
function statusOf({ archivedAt, progress }: TaskListRow): {
  label: string
  tone: StatusTone
} {
  if (archivedAt !== null) return { label: 'Archived', tone: 'neutral' }
  return progress.total > 0 && progress.completed === progress.total
    ? { label: 'Completed', tone: 'positive' }
    : { label: 'Open', tone: 'info' }
}

const base: ListDefinition<TaskListRow> = {
  copy: {
    section: 'Task lists',
    noun: 'task lists',
    empty: {
      title: 'No task lists yet',
      description: 'A task list groups issues of this project into one step.',
    },
    noResults: { title: 'No task lists match' },
    error: { title: 'Task lists could not be loaded' },
  },
  searchPlaceholder: 'Search task lists by name…',
  href: issuesHref,
  columns: (context) => ({
    name: {
      cell: (list) => (
        <RecordName
          name={list.name}
          href={issuesHref(list)}
          detail={list.description}
        />
      ),
    },
    status: { cell: (list) => <StatusCell {...statusOf(list)} /> },
    goal: { cell: ({ goalName }) => goalName ?? NONE },
    owner: {
      cell: ({ ownerUserId }) => <PersonCell id={ownerUserId} {...context} />,
    },
    targetDate: {
      cell: ({ targetDate }) => <DateCell value={targetDate} />,
      cellClassName: 'tabular-nums',
    },
    progress: {
      cell: ({ progress }) => <WorkProgressCell progress={progress} />,
    },
  }),
  phoneRow: ({ people }) => ({
    label: ({ name }) => `Open the issues of ${name}`,
    primary: ({ name }) => name,
    secondary: (list) => [
      list.archivedAt === null ? null : 'Archived',
      list.goalName,
      list.ownerUserId ? personLabel(people, list.ownerUserId, '') : null,
      workLabel(list.progress),
    ],
    meta: ({ targetDate }) =>
      targetDate === null ? null : formatDate(targetDate),
  }),
  groupValue: (list, field) =>
    field === 'goal'
      ? list.goalId
      : field === 'owner'
        ? list.ownerUserId
        : null,
  groupLabel: (list, field, { people }) => {
    if (field === 'goal') return list.goalName ?? 'No goal'
    return field === 'owner'
      ? personLabel(people, list.ownerUserId, 'No owner')
      : undefined
  },
}

/** `order` with one task list moved a step past the list beside it. */
export function moveTaskList(
  order: readonly string[],
  id: string,
  step: -1 | 1
): string[] | null {
  const from = order.indexOf(id)
  const to = from + step
  if (from < 0 || to < 0 || to >= order.length) return null
  const next = order.filter((other) => other !== id)
  next.splice(to, 0, id)
  return next
}

export function TaskListsList({
  projectId,
  served,
  actions,
  order,
  newHref,
}: {
  projectId: string
  served: ServedRows<ListPage<TaskListRow>>
  actions: PageAction[]
  /** Every live task list in its manual order, when the person may edit. */
  order: string[] | null
  newHref?: string
}) {
  const router = useRouter()
  const view = useResourceViewContext()
  const [sort, ...others] = view.activeSort
  // A move is only visible in the order it changes.
  const manual =
    others.length === 0 &&
    sort?.field === 'position' &&
    sort.direction === 'asc' &&
    !view.activeGroupBy

  const definition = useMemo<ListDefinition<TaskListRow>>(() => {
    if (!order) return base
    const run = async (
      change: Promise<{ error: { message: string } | null }>,
      failed: string
    ) => {
      const { error } = await change
      if (error) toast.error(failed, { description: error.message })
      else router.refresh()
    }
    const move = (list: TaskListRow, step: -1 | 1, label: string) => {
      const next = manual ? moveTaskList(order, list.id, step) : null
      return next
        ? [
            {
              label,
              onSelect: () =>
                void run(
                  taskListsClient.reorder(projectId, next),
                  'The order could not be saved'
                ),
            },
          ]
        : []
    }
    return {
      ...base,
      rowActions: (list): ListRowAction[] => [
        {
          label: 'Edit',
          href: `/task-lists/${encodeURIComponent(list.id)}/edit`,
        },
        ...move(list, -1, 'Move up'),
        ...move(list, 1, 'Move down'),
        list.archivedAt === null
          ? {
              label: 'Archive',
              onSelect: () =>
                void run(
                  taskListsClient.archive(list.id),
                  'The task list could not be archived'
                ),
            }
          : {
              label: 'Restore',
              onSelect: () =>
                void run(
                  taskListsClient.restore(list.id),
                  'The task list could not be restored'
                ),
            },
      ],
    }
  }, [manual, order, projectId, router])

  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={
        newHref ? { label: 'New task list', href: newHref } : undefined
      }
    />
  )
}
