'use client'

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { ReviewListRow } from '@876/projects/contracts'

import { CalendarDaysIcon } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import { client } from '@/lib/client'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  choiceLabel,
  DateCell,
  IssueCell,
  NONE,
  PersonCell,
  ProjectCell,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const label = (field: string, value: string) =>
  choiceLabel('projects.reviews', field, value)

const RISK_TONES: Record<ReviewListRow['risk'], StatusTone> = {
  critical: 'negative',
  high: 'warning',
  medium: 'info',
  low: 'neutral',
}

const isOpen = ({ reviewedAt }: ReviewListRow) => reviewedAt === null
const statusOf = (change: ReviewListRow) =>
  isOpen(change) ? 'open' : 'resolved'

const definitionFor = (digestPath: string): ListDefinition<ReviewListRow> => {
  // The day's digest shows the change in full, with its tour and pull request.
  const changeHref = ({ createdAt }: ReviewListRow) =>
    `${digestPath}?date=${new Date(createdAt * 1000).toISOString().slice(0, 10)}`
  return {
    copy: {
      section: 'Reviews',
      noun: 'changes',
      empty: {
        title: 'Nothing to review',
        description:
          'Changes to how the product behaves show here until a person reviews them.',
      },
      noResults: { title: 'No changes match' },
      error: { title: 'Changes could not be loaded' },
    },
    searchPlaceholder: 'Search changes…',
    href: changeHref,
    columns: (context) => ({
      summary: {
        cell: (change) => (
          <RecordName
            name={change.summary}
            href={changeHref(change)}
            trailing={
              change.surprised ? <Badge tone="warning">Unexpected</Badge> : null
            }
          />
        ),
      },
      status: {
        cell: (change) => (
          <StatusCell
            label={label('status', statusOf(change))}
            tone={isOpen(change) ? 'warning' : 'positive'}
          />
        ),
      },
      category: {
        cell: ({ category }) => label('category', category),
        cellClassName: 'text-fg-muted',
      },
      risk: {
        cell: ({ risk }) => (
          <StatusCell label={label('risk', risk)} tone={RISK_TONES[risk]} />
        ),
      },
      module: { cell: ({ module }) => module?.name ?? NONE },
      project: {
        cell: ({ projectId, projectName }) => (
          <ProjectCell id={projectId} name={projectName} />
        ),
      },
      issue: { cell: ({ issue }) => <IssueCell issue={issue} /> },
      created: {
        cell: ({ createdAt }) => <DateCell value={createdAt} />,
        cellClassName: 'text-fg-muted tabular-nums',
      },
      reviewer: {
        cell: ({ reviewedByUserId }) => (
          <PersonCell id={reviewedByUserId} {...context} />
        ),
      },
      reviewed: {
        cell: ({ reviewedAt }) => <DateCell value={reviewedAt} />,
        cellClassName: 'text-fg-muted tabular-nums',
      },
    }),
    phoneRow: () => ({
      label: ({ summary }) => `Open ${summary}`,
      primary: ({ summary }) => summary,
      secondary: (change) => [
        isOpen(change) ? null : label('status', 'resolved'),
        `${label('risk', change.risk)} risk`,
        change.module?.name,
        change.projectName,
      ],
      meta: ({ createdAt }) => formatDate(createdAt),
    }),
    groupValue: (change, field) => {
      switch (field) {
        case 'status':
          return statusOf(change)
        case 'category':
          return change.category
        case 'risk':
          return change.risk
        case 'project':
          return change.projectId
        default:
          return null
      }
    },
    groupLabel: (change, field) =>
      field === 'project' ? change.projectName : undefined,
  }
}

export function ReviewsList({
  served,
  basePath,
  canMaintain,
}: {
  served: ServedRows<ListPage<ReviewListRow>>
  basePath: string
  /** Whether the person may mark a change as reviewed. */
  canMaintain: boolean
}) {
  const router = useRouter()
  const digestPath = `${basePath}/daily`
  const definition = useMemo<ListDefinition<ReviewListRow>>(() => {
    const plain = definitionFor(digestPath)
    if (!canMaintain) return plain
    const review = async (changes: ReviewListRow[]) => {
      const results = await Promise.all(
        changes.map(({ projectId, id }) =>
          client.dailyReview.markChangeReviewed(projectId, id)
        )
      )
      const failed = results.filter(({ error }) => error)
      if (failed.length > 0)
        toast.error(
          changes.length === 1
            ? 'The change was not marked as reviewed'
            : `${failed.length} of ${changes.length} changes were not marked as reviewed`,
          { description: failed[0]!.error!.message }
        )
      router.refresh()
    }
    return {
      ...plain,
      rowActions: (change) =>
        isOpen(change)
          ? [{ label: 'Mark reviewed', onSelect: () => void review([change]) }]
          : [],
      bulkActions: [
        {
          id: 'reviews.mark-reviewed',
          label: 'Mark reviewed',
          eligible: isOpen,
          async onSelect(changes, clear) {
            await review(changes)
            clear()
          },
        },
      ],
    }
  }, [digestPath, canMaintain, router])
  const actions = useMemo<PageAction[]>(
    () => [
      {
        id: 'reviews.digest',
        kind: 'link',
        href: digestPath,
        label: 'Daily digest',
        icon: <CalendarDaysIcon aria-hidden="true" />,
        placement: 'secondary',
      },
    ],
    [digestPath]
  )
  return (
    <ListSection definition={definition} served={served} actions={actions} />
  )
}
