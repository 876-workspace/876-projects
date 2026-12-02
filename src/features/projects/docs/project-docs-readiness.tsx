'use client'

import { useState } from 'react'
import Link from 'next/link'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { RecordTableRow } from '@/components/patterns/record-table-row'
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
  const columns = [
    { key: 'page', header: 'Page' },
    { key: 'product', header: 'Product' },
    { key: 'doc-set', header: 'Doc set' },
    ...(!foldState ? [{ key: 'state', header: 'State' }] : []),
    { key: 'changed-by', header: 'Changed by' },
    { key: 'updated', header: 'Updated' },
  ]

  const cardDescription =
    foldState && activeTab !== 'all'
      ? `All ${activeTabLabel}`
      : foldState && displayedRows[0]
        ? `All ${displayedRows[0].readinessLabel}`
        : undefined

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

      <Card aria-label="Coverage" className={cardDescription ? undefined : 'py-2'}>
        {cardDescription ? (
          <CardHeader>
            <CardDescription>{cardDescription}</CardDescription>
          </CardHeader>
        ) : null}
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key}>{column.header}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayedRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>Nothing is in this state.</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((row) => {
                  const traceItems = buildDocTraceItems(projectId, row)
                  const placement = row.pageKey
                    ? placements[row.pageKey]
                    : undefined
                  const pageHref = row.pageKey
                    ? row.readiness === 'awaiting-approval'
                      ? maintainPageHref(base, row.pageKey)
                      : docsPageHref(base, row.pageKey)
                    : null
                  return (
                    <RecordTableRow
                      key={`${row.kind}:${row.id}`}
                      href={pageHref ?? base}
                    >
                      <TableCell className="max-w-xs whitespace-normal">
                        {pageHref ? (
                          <Link
                            href={pageHref}
                            className="focus-visible:outline-info text-fg hover:text-info text-body font-medium hover:underline focus-visible:outline-2"
                          >
                            {row.title}
                          </Link>
                        ) : (
                          <span className="text-fg text-body font-medium">
                            {row.title}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-fg-muted text-small">
                        {placement?.product ?? '—'}
                      </TableCell>
                      <TableCell className="text-fg-muted text-small">
                        {placement?.set ?? '—'}
                      </TableCell>
                      {!foldState ? (
                        <TableCell>
                          {row.readiness === 'current' ? (
                            <span className="text-fg-muted text-small">
                              {row.readinessLabel}
                            </span>
                          ) : (
                            <Badge tone={readinessTone(row.readiness)}>
                              {row.readinessLabel}
                            </Badge>
                          )}
                          {row.needsRewriting ? (
                            <span className="text-amber-fg ml-2 text-xs font-medium">
                              Needs rewriting
                            </span>
                          ) : null}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-xs whitespace-normal">
                        {traceItems.length > 0 ? (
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
                        )}
                      </TableCell>
                      <TableCell className="text-fg-muted text-right text-xs tabular-nums">
                        {new Date(row.updatedAt * 1000).toLocaleDateString(
                          'en-GB',
                          {
                            timeZone: 'UTC',
                          }
                        )}
                      </TableCell>
                    </RecordTableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </section>
  )
}
