'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import {
  DOCS_READINESS_LABELS,
  DOCS_READINESS_STATES,
  type DocsReadinessState,
} from '@876/projects/docs-readiness'
import type {
  ProjectDocReadinessRow,
  ProjectDocsReadinessData,
} from '@876/projects/project-reads'
import { Badge } from '@/design-system/primitives/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from '@/design-system/data/card'
import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { docsPageHref } from '@/features/docs/docs-tree'
import { maintainPageHref } from '@/features/projects/docs/maintain-page-href'
import type { TraceLinkItem } from '@/features/projects/traces/traces-to-section'
import { runLabel } from '@/features/delivery/lib/run-label'

/** Where a page sits, by page key: its product (or the Project's name) and doc set. */
export type ProjectDocsPlacements = Record<
  string,
  { product: string; set: string }
>

export type ProjectDocsReadinessProps = {
  projectId: string
  data: ProjectDocsReadinessData
  /** From the Docs catalog; pages with no entry show a dash. */
  placements?: ProjectDocsPlacements
}

type ReadinessTabKey = 'all' | DocsReadinessState

export function readinessTone(
  readiness: DocsReadinessState
): 'positive' | 'warning' | 'negative' | 'info' {
  switch (readiness) {
    case 'current':
      return 'positive'
    case 'needs-update':
      return 'warning'
    case 'missing':
      return 'negative'
    case 'awaiting-approval':
      return 'info'
  }
}

export function readinessTabs(
  data: ProjectDocsReadinessData
): Array<{ key: ReadinessTabKey; label: string; count: number }> {
  return [
    { key: 'all', label: 'All', count: data.rows.length },
    ...DOCS_READINESS_STATES.filter(
      (state) => state !== 'awaiting-approval' || data.approvalEnabled
    ).map((state) => ({
      key: state,
      label: DOCS_READINESS_LABELS[state],
      count: data.counts[state],
    })),
  ]
}

export function buildDocTraceItems(
  projectId: string,
  row: ProjectDocReadinessRow
): TraceLinkItem[] {
  const items: TraceLinkItem[] = []
  const { provenance } = row
  if (provenance.plan) {
    items.push({
      id: provenance.plan.id,
      kind: 'plan',
      label: provenance.plan.title,
      href: `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(provenance.plan.id)}`,
    })
  }
  if (provenance.issue) {
    items.push({
      id: provenance.issue.id,
      kind: 'issue',
      label: provenance.issue.identifier,
      meta: provenance.issue.title,
      href: `/issues/${encodeURIComponent(provenance.issue.id)}`,
    })
  }
  if (provenance.run) {
    items.push({
      id: provenance.run.id,
      kind: 'run',
      label: runLabel({
        issueIdentifier: provenance.issue?.identifier,
        title: provenance.run.title,
        number: provenance.run.number,
      }),
      meta: provenance.run.title,
      href: `/runs/${encodeURIComponent(provenance.run.id)}`,
    })
  }
  if (provenance.report && provenance.run) {
    items.push({
      id: provenance.report.id,
      kind: 'report',
      label: provenance.report.title,
      href: `/runs/${encodeURIComponent(provenance.run.id)}?section=reports`,
    })
  }
  return items
}

function pageHrefFor(base: string, row: ProjectDocReadinessRow): string | null {
  if (!row.pageKey) return null
  return row.readiness === 'awaiting-approval'
    ? maintainPageHref(base, row.pageKey)
    : docsPageHref(base, row.pageKey)
}

const updatedOn = (row: ProjectDocReadinessRow) =>
  new Date(row.updatedAt * 1000).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
  })

export function ProjectDocsReadiness({
  projectId,
  data,
  placements = {},
}: ProjectDocsReadinessProps) {
  const [activeTab, setActiveTab] = useState<ReadinessTabKey>('all')
  const base = `/projects/${encodeURIComponent(projectId)}/docs`

  const tabs = readinessTabs(data)

  const displayedRows =
    activeTab === 'all' ? data.rows : data.byReadiness[activeTab]

  const foldState =
    activeTab !== 'all' ||
    (displayedRows.length >= 2 &&
      new Set(displayedRows.map((row) => row.readiness)).size === 1)
  const activeTabLabel = tabs.find((tab) => tab.key === activeTab)?.label

  const cardDescription =
    foldState && activeTab !== 'all'
      ? `All ${activeTabLabel}`
      : foldState && displayedRows[0]
        ? `All ${displayedRows[0].readinessLabel}`
        : undefined

  const phoneRow = useMemo<PhoneRowDefinition<ProjectDocReadinessRow>>(
    () => ({
      key: (row) => `${row.kind}:${row.id}`,
      href: (row) => pageHrefFor(base, row) ?? base,
      primary: (row) => row.title,
      secondary: (row) => {
        const placement = row.pageKey ? placements[row.pageKey] : undefined
        return [placement?.product, placement?.set, updatedOn(row)]
      },
      meta: (row) => row.readinessLabel,
      chevron: true,
    }),
    [base, placements]
  )

  const columns = useMemo<ColumnDef<ProjectDocReadinessRow, unknown>[]>(() => {
    const cols: ColumnDef<ProjectDocReadinessRow, unknown>[] = [
      {
        id: 'page',
        accessorKey: 'title',
        enableSorting: false,
        meta: {
          cellClassName: 'max-w-xs whitespace-normal',
        } satisfies DataTableColumnMeta,
        header: 'Page',
        cell: ({ row }) => {
          const item = row.original
          const pageHref = pageHrefFor(base, item)
          return pageHref ? (
            <Link
              href={pageHref}
              className="focus-visible:outline-info text-fg hover:text-info text-body font-medium hover:underline focus-visible:outline-2"
            >
              {item.title}
            </Link>
          ) : (
            <span className="text-fg text-body font-medium">{item.title}</span>
          )
        },
      },
      {
        id: 'product',
        accessorFn: (row) =>
          (row.pageKey ? placements[row.pageKey]?.product : undefined) ?? '',
        enableSorting: false,
        meta: {
          cellClassName: 'text-fg-muted text-small',
        } satisfies DataTableColumnMeta,
        header: 'Product',
        cell: ({ row }) => {
          const placement = row.original.pageKey
            ? placements[row.original.pageKey]
            : undefined
          return placement?.product ?? '—'
        },
      },
      {
        id: 'doc-set',
        accessorFn: (row) =>
          (row.pageKey ? placements[row.pageKey]?.set : undefined) ?? '',
        enableSorting: false,
        meta: {
          cellClassName: 'text-fg-muted text-small',
        } satisfies DataTableColumnMeta,
        header: 'Doc set',
        cell: ({ row }) => {
          const placement = row.original.pageKey
            ? placements[row.original.pageKey]
            : undefined
          return placement?.set ?? '—'
        },
      },
    ]

    if (!foldState) {
      cols.push({
        id: 'state',
        accessorKey: 'readinessLabel',
        enableSorting: false,
        header: 'State',
        cell: ({ row }) => {
          const item = row.original
          return (
            <>
              {item.readiness === 'current' ? (
                <span className="text-fg-muted text-small">
                  {item.readinessLabel}
                </span>
              ) : (
                <Badge tone={readinessTone(item.readiness)}>
                  {item.readinessLabel}
                </Badge>
              )}
              {item.needsRewriting ? (
                <span className="text-amber-fg ml-2 text-xs font-medium">
                  Needs rewriting
                </span>
              ) : null}
            </>
          )
        },
      })
    }

    cols.push(
      {
        id: 'changed-by',
        enableSorting: false,
        meta: {
          cellClassName: 'text-xs whitespace-normal',
        } satisfies DataTableColumnMeta,
        header: 'Changed by',
        cell: ({ row }) => {
          const traceItems = buildDocTraceItems(projectId, row.original)
          return traceItems.length > 0 ? (
            <ul className="flex flex-wrap gap-x-2 gap-y-1">
              {traceItems.map((item) => (
                <li key={`${item.kind}:${item.id}`}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      className="focus-visible:outline-info text-info hover:underline focus-visible:outline-2"
                    >
                      {item.label}
                    </Link>
                  ) : (
                    item.label
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-fg-muted">—</span>
          )
        },
      },
      {
        id: 'updated',
        accessorFn: updatedOn,
        enableSorting: false,
        meta: {
          cellClassName: 'text-fg-muted text-right text-xs tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Updated',
      }
    )

    return cols
  }, [base, foldState, placements, projectId])

  return (
    <section aria-label="Coverage" className="flex flex-col gap-4">
      <SegmentedControl
        ariaLabel="Documentation readiness filter"
        value={activeTab}
        onValueChange={setActiveTab}
        options={tabs.map((tab) => ({
          value: tab.key,
          label: (
            <>
              <span>{tab.label}</span>
              <span className="text-fg-muted text-caption font-normal tabular-nums">
                {tab.count}
              </span>
            </>
          ),
        }))}
      />

      <Card
        aria-label="Coverage"
        className={cardDescription ? undefined : 'py-2'}
      >
        {cardDescription ? (
          <CardHeader>
            <CardDescription>{cardDescription}</CardDescription>
          </CardHeader>
        ) : null}
        <CardContent className="px-0">
          <DataTable
            columns={columns}
            data={displayedRows}
            getRowId={(row) => `${row.kind}:${row.id}`}
            getRowHref={(row) => pageHrefFor(base, row) ?? base}
            phoneRow={phoneRow}
            emptyState={
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>Nothing is in this state.</EmptyTitle>
                </EmptyHeader>
              </Empty>
            }
          />
        </CardContent>
      </Card>
    </section>
  )
}
