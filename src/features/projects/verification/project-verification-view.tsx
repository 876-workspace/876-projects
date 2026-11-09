'use client'

import { useState } from 'react'
import type {
  ProjectVerificationData,
  VerificationTraceRow,
} from '@876/projects'
import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { TracesToSection } from '@/features/projects/traces/traces-to-section'
import { runLabel } from '@/features/delivery/lib/run-label'
import { ExternalLink, GitCommitVertical } from '@/components/ui/icons'

export type ProjectVerificationViewProps = {
  projectId: string
  data: ProjectVerificationData
}

type TabKey = 'all' | 'verified' | 'pending' | 'failed' | 'waived'

export function ProjectVerificationView({
  projectId,
  data,
}: ProjectVerificationViewProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('all')

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'all', label: 'All', count: data.rows.length },
    { key: 'verified', label: 'Verified', count: data.counts.verified },
    { key: 'pending', label: 'Pending', count: data.counts.pending },
    { key: 'failed', label: 'Failed', count: data.counts.failed },
    { key: 'waived', label: 'Waived / N/A', count: data.counts.waived },
  ]

  const displayedRows =
    activeTab === 'all'
      ? data.rows
      : activeTab === 'waived'
        ? data.byBucket.waived
        : data.byBucket[activeTab]

  function getTone(
    status: VerificationTraceRow['friendlyStatus']
  ): 'positive' | 'info' | 'negative' | 'neutral' {
    switch (status) {
      case 'Verified':
        return 'positive'
      case 'Pending':
        return 'info'
      case 'Failed':
        return 'negative'
      case 'Waived':
      case 'Not applicable':
      default:
        return 'neutral'
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {data.truncated && (
        <p className="text-fg-muted text-sm" role="status">
          Counts cover every criterion and check; the newest {data.rows.length}{' '}
          rows are listed.
        </p>
      )}
      <p className="text-fg-muted text-xs">
        Criteria show the Issue&apos;s newest Run as an approximate trace;
        checks belong to their Run exactly.
      </p>
      {/* Verification Filter Tabs */}
      <div className="border-line border-b pb-1">
        <nav
          aria-label="Verification tabs"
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
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-3.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-surface text-fg border-info border-b-2 font-semibold shadow-xs'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-2'
                }`}
              >
                <span>{tab.label}</span>
                <span className="bg-surface-2 border-line text-fg-muted rounded-full border px-1.5 py-0.5 text-xs font-normal">
                  {tab.count}
                </span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* Verification Table */}
      <ProjectsTableCard
        ariaLabel="Verification records"
        description="Every acceptance criterion and check traced from Issue to Run and evidence."
      >
        <ProjectsTable
          caption="Verification Traces"
          columns={[
            { key: 'evidence', header: 'Criterion / Check' },
            { key: 'trace', header: 'Traces To (Issue → Run → Check)' },
            { key: 'status', header: 'Status' },
            { key: 'updated', header: 'Updated' },
          ]}
        >
          {displayedRows.length === 0 ? (
            <ProjectsTableEmpty
              colSpan={4}
              title="No verification items in this view"
              description="Verification criteria and test runs will appear here as work progresses."
            />
          ) : (
            displayedRows.map((row) => {
              const rowHref = row.issue
                ? `/issues/${encodeURIComponent(row.issue.id)}`
                : row.run
                  ? `/runs/${encodeURIComponent(row.run.id)}`
                  : `/projects/${encodeURIComponent(projectId)}/verification`
              return (
                <ProjectsTableRow key={row.id} href={rowHref}>
                  {/* Evidence & Criterion */}
                  <td className="max-w-xs">
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-fg text-sm font-medium">
                          {row.title}
                        </span>
                        {row.isGitHubEvidence && (
                          <span className="inline-flex items-center gap-1 rounded-xs border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                            <GitCommitVertical className="size-3" />
                            <span>GitHub Evidence</span>
                          </span>
                        )}
                      </div>
                      {row.externalUrl && (
                        <a
                          href={row.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-info inline-flex items-center gap-1 text-xs hover:underline"
                        >
                          <span>View evidence</span>
                          <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                  </td>

                  {/* Traces To: Issue -> Run -> Check */}
                  <td>
                    <TracesToSection
                      compact
                      items={[
                        ...(row.issue
                          ? [
                              {
                                id: row.issue.id,
                                kind: 'issue' as const,
                                label: row.issue.identifier,
                                href: `/issues/${encodeURIComponent(row.issue.id)}`,
                              },
                            ]
                          : []),
                        ...(row.run
                          ? [
                              {
                                id: row.run.id,
                                kind: 'run' as const,
                                label: runLabel({
                                  issueIdentifier: row.issue?.identifier,
                                  title: row.run.title,
                                  number: row.run.number,
                                }),
                                href: `/runs/${encodeURIComponent(row.run.id)}`,
                              },
                            ]
                          : []),
                        ...(row.check
                          ? [
                              {
                                id: row.check.id,
                                kind: 'verification' as const,
                                label: row.check.name,
                                meta: row.friendlyStatus,
                              },
                            ]
                          : []),
                      ]}
                    />
                  </td>

                  {/* Status */}
                  <td>
                    <StatusChip tone={getTone(row.friendlyStatus)}>
                      {row.friendlyStatus}
                    </StatusChip>
                  </td>

                  {/* Updated Date */}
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
    </div>
  )
}
