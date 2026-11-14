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
import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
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

  return (
    <section aria-label="Coverage" className="flex flex-col gap-4">
      <div className="border-line border-b pb-1">
        <nav
          aria-label="Documentation readiness filter"
          className="flex flex-wrap items-center gap-1"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-info bg-surface text-fg border-b-2 font-semibold shadow-xs'
                    : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
                }`}
              >
                <span>{tab.label}</span>
                <span className="border-line bg-surface-2 text-fg-muted rounded-full border px-1.5 py-0.5 text-[11px] font-normal">
                  {tab.count}
                </span>
              </button>
            )
          })}
        </nav>
      </div>

      <ProjectsTableCard ariaLabel="Coverage">
        <ProjectsTable
          columns={[
            { key: 'page', header: 'Page' },
            { key: 'product', header: 'Product' },
            { key: 'doc-set', header: 'Doc set' },
            { key: 'state', header: 'State' },
            { key: 'changed-by', header: 'Changed by' },
            { key: 'updated', header: 'Updated' },
          ]}
        >
          {displayedRows.length === 0 ? (
            <ProjectsTableEmpty colSpan={6} title="Nothing is in this state." />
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
                <ProjectsTableRow
                  key={`${row.kind}:${row.id}`}
                  href={pageHref ?? base}
                >
                  <td className="max-w-xs">
                    {pageHref ? (
                      <Link
                        href={pageHref}
                        className="focus-visible:outline-info text-fg hover:text-info text-sm font-medium hover:underline focus-visible:outline-2"
                      >
                        {row.title}
                      </Link>
                    ) : (
                      <span className="text-fg text-sm font-medium">
                        {row.title}
                      </span>
                    )}
                  </td>
                  <td className="text-fg-muted text-xs">
                    {placement?.product ?? '—'}
                  </td>
                  <td className="text-fg-muted text-xs">
                    {placement?.set ?? '—'}
                  </td>
                  <td>
                    <StatusChip tone={readinessTone(row.readiness)}>
                      {row.readinessLabel}
                    </StatusChip>
                    {row.needsRewriting ? (
                      <span className="text-fg-muted ml-2 text-xs">
                        Needs rewriting
                      </span>
                    ) : null}
                  </td>
                  <td className="text-xs">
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
                      <span className="text-fg-subtle">—</span>
                    )}
                  </td>
                  <td className="projects-numeric text-fg-muted text-xs">
                    {new Date(row.updatedAt * 1000).toLocaleDateString(
                      'en-GB',
                      {
                        timeZone: 'UTC',
                      }
                    )}
                  </td>
                </ProjectsTableRow>
              )
            })
          )}
        </ProjectsTable>
      </ProjectsTableCard>
    </section>
  )
}
