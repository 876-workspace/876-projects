'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { DecisionListRow } from '@876/projects/contracts'

import { Badge } from '@/design-system/primitives/badge'
import {
  decisionRecordHref,
  decisionScopeHref,
} from '@/features/decisions/decision-link'
import {
  decisionStatusLabel,
  decisionStatusTone,
} from '@/features/decisions/decision-status'
import { formatDate } from '@/features/projects/format-date'
import type { ServedRows } from '@/lib/views/view-list-request'

import { DecisionReviewDialog } from './decision-review-dialog'
import {
  choiceLabel,
  DateCell,
  NONE,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

/** A decision kept in a Git file is changed there, never here. */
const canReview = ({ status, provenance }: DecisionListRow) =>
  status === 'proposed' && provenance !== 'git'

const definitionFor = (projectId: string): ListDefinition<DecisionListRow> => ({
  copy: {
    section: 'Decisions',
    noun: 'decisions',
    empty: {
      title: 'No decisions yet',
      description:
        'Choices that agents and people record during the work show here.',
    },
    noResults: { title: 'No decisions match' },
    error: { title: 'Decisions could not be loaded' },
  },
  searchPlaceholder: 'Search decisions…',
  href: ({ id }) => decisionRecordHref(projectId, id),
  columns: () => ({
    decision: {
      cell: (decision) => (
        <RecordName
          name={decision.title}
          href={decisionRecordHref(projectId, decision.id)}
          detail={[
            decision.displayId,
            decision.provenance === 'git' ? decision.sourceRef : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          trailing={
            decision.status === 'proposed' ? (
              <Badge tone="warning">Needs review</Badge>
            ) : null
          }
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell
          label={decisionStatusLabel(status)}
          tone={decisionStatusTone(status)}
        />
      ),
    },
    category: {
      cell: ({ category }) =>
        category
          ? choiceLabel('projects.decisions', 'category', category)
          : NONE,
      cellClassName: 'text-fg-muted',
    },
    scope: {
      cell: ({ scope }) => {
        const href = decisionScopeHref(projectId, scope)
        return href ? (
          <Link href={href} className="block truncate hover:underline">
            {scope.label}
          </Link>
        ) : (
          <span className="block truncate">{scope.label}</span>
        )
      },
    },
    author: { cell: ({ author }) => author.label },
    decided: {
      cell: ({ decidedAt }) => <DateCell value={decidedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: ({ status, displayId, scope }) => [
      status === 'proposed'
        ? 'Needs review'
        : status === 'accepted'
          ? null
          : decisionStatusLabel(status),
      displayId,
      scope.label,
    ],
    meta: ({ decidedAt, createdAt }) => formatDate(decidedAt ?? createdAt),
  }),
  groupValue: (decision, field) => {
    if (field === 'status') return decision.status
    if (field === 'category') return decision.category
    return field === 'plan' ? (decision.planId ?? null) : null
  },
  groupLabel: (decision, field) =>
    field === 'plan'
      ? decision.planId
        ? decision.scope.label
        : 'No plan'
      : undefined,
})

export function DecisionsList({
  projectId,
  served,
  mayReview,
}: {
  projectId: string
  served: ServedRows<ListPage<DecisionListRow>>
  /** Whether the person may accept and reject decisions. */
  mayReview: boolean
}) {
  const [reviewing, setReviewing] = useState<DecisionListRow | null>(null)
  const definition = useMemo<ListDefinition<DecisionListRow>>(
    () => ({
      ...definitionFor(projectId),
      ...(mayReview && {
        rowActions: (decision) =>
          canReview(decision)
            ? [
                {
                  label: 'Review decision',
                  onSelect: () => setReviewing(decision),
                },
              ]
            : [],
      }),
    }),
    [projectId, mayReview]
  )
  return (
    <>
      <ListSection definition={definition} served={served} />
      {reviewing ? (
        <DecisionReviewDialog
          key={reviewing.id}
          decision={reviewing}
          href={decisionRecordHref(projectId, reviewing.id)}
          onClose={() => setReviewing(null)}
        />
      ) : null}
    </>
  )
}
