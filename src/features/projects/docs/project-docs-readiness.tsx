'use client'

import { useState } from 'react'
import Link from 'next/link'
import type {
  DocReadinessFriendlyLabel,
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
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { runLabel } from '@/features/delivery/lib/run-label'

export type ProjectDocsReadinessProps = {
  projectId: string
  data: ProjectDocsReadinessData
}

type ReadinessTabKey =
  'all' | 'current' | 'needs-update' | 'missing' | 'under-review'

function readinessTone(
  label: DocReadinessFriendlyLabel
): 'positive' | 'warning' | 'negative' | 'info' {
  switch (label) {
    case 'Current':
      return 'positive'
    case 'Needs update':
      return 'warning'
    case 'Missing':
      return 'negative'
    case 'Under review':
      return 'info'
  }
}

export function buildDocTraceItems(
  projectId: string,
  row: ProjectDocReadinessRow
): TraceLinkItem[] {
  const items: TraceLinkItem[] = []
  const { provenance } = row
  if (provenance.entity) {
    items.push({
      id: provenance.entity.id,
      kind: 'context',
      label: provenance.entity.name,
      href: `/projects/${encodeURIComponent(projectId)}/context`,
    })
  }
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
}: ProjectDocsReadinessProps) {
  const [activeTab, setActiveTab] = useState<ReadinessTabKey>('all')
  const base = `/projects/${encodeURIComponent(projectId)}/docs`

  const tabs: Array<{ key: ReadinessTabKey; label: string; count: number }> = [
    { key: 'all', label: 'All units & obligations', count: data.rows.length },
    { key: 'current', label: 'Current', count: data.counts.current },
    {
      key: 'needs-update',
      label: 'Needs update',
      count: data.counts.needsUpdate,
    },
    { key: 'missing', label: 'Missing', count: data.counts.missing },
    {
      key: 'under-review',
      label: 'Under review',
      count: data.counts.underReview,
    },
  ]

  const displayedRows =
    activeTab === 'all'
      ? data.rows
      : activeTab === 'current'
        ? data.byReadiness.current
        : activeTab === 'needs-update'
          ? data.byReadiness.needsUpdate
          : activeTab === 'missing'
            ? data.byReadiness.missing
            : data.byReadiness.underReview

  return (
    <section
      aria-label="Documentation readiness"
      className="flex flex-col gap-4"
    >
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

      <ProjectsTableCard
        ariaLabel="Documentation readiness and provenance"
        description="Readiness across documentation units and reconciliation obligations with Plan, Issue, Run, and report provenance."
      >
        <ProjectsTable
          caption="Documentation Readiness"
          columns={[
            { key: 'unit', header: 'Doc unit / Obligation' },
            { key: 'readiness', header: 'Readiness' },
            {
              key: 'provenance',
              header: 'Provenance (Plan · Issue · Run · Report)',
            },
            { key: 'updated', header: 'Updated' },
          ]}
        >
          {displayedRows.length === 0 ? (
            <ProjectsTableEmpty
              colSpan={4}
              title="No documentation items in this readiness state"
              description="Documentation units and reconciliation obligations appear here as project work progresses."
            />
          ) : (
            displayedRows.map((row) => {
              const traceItems = buildDocTraceItems(projectId, row)
              const rowHref = row.pageKey
                ? docsPageHref(base, row.pageKey)
                : `${base}/docs`
              return (
                <ProjectsTableRow key={`${row.kind}:${row.id}`} href={rowHref}>
                  <td className="max-w-xs">
                    <div className="flex flex-col gap-0.5">
                      {row.pageKey ? (
                        <Link
                          href={docsPageHref(base, row.pageKey)}
                          className="focus-visible:outline-info text-fg hover:text-info text-sm font-medium hover:underline focus-visible:outline-2"
                        >
                          {row.title}
                        </Link>
                      ) : (
                        <span className="text-fg text-sm font-medium">
                          {row.title}
                        </span>
                      )}
                      <span className="text-fg-subtle font-mono text-[11px]">
                        {row.kind === 'obligation'
                          ? `Obligation · ${row.rawStatus}`
                          : `${row.unitKind ?? 'page'} · ${row.pageKey}`}
                      </span>
                    </div>
                  </td>
                  <td>
                    <StatusChip tone={readinessTone(row.friendlyReadiness)}>
                      {row.friendlyReadiness}
                    </StatusChip>
                  </td>
                  <td>
                    {traceItems.length > 0 ? (
                      <TracesToSection
                        items={traceItems}
                        title="Traces to"
                        compact
                      />
                    ) : (
                      <span className="text-fg-subtle text-xs">
                        No linked provenance
                      </span>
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
