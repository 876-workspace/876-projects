'use client'

import { useState } from 'react'
import type {
  ProjectVerificationData,
  VerificationTraceRow,
} from '@876/projects'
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
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import {
  DensityControl,
  useListDensity,
} from '@/components/patterns/density-control'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { NativeSelect } from '@/design-system/forms/native-select'
import { TracesToSection } from '@/features/projects/traces/traces-to-section'
import { runLabel } from '@/features/delivery/lib/run-label'
import { ExternalLink, GitCommitVertical } from '@/components/ui/icons'

export type ProjectVerificationViewProps = {
  title?: string
  description?: string
  projectId: string
  data: ProjectVerificationData
}

type TabKey = 'all' | 'verified' | 'pending' | 'failed' | 'waived'

export function ProjectVerificationView({
  title = 'Verification',
  description,
  projectId,
  data,
}: ProjectVerificationViewProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('all')
  const [density, setDensity] = useListDensity('project-verification')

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

  const foldStatus =
    activeTab !== 'all' && activeTab !== 'waived'
      ? true
      : displayedRows.length >= 2 &&
        new Set(displayedRows.map((row) => row.friendlyStatus)).size === 1

  const activeTabLabel = tabs.find((tab) => tab.key === activeTab)?.label

  const columns = [
    { key: 'evidence', header: 'Criterion / Check' },
    { key: 'trace', header: 'Traces To (Issue → Run → Check)' },
    ...(!foldStatus ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'updated', header: 'Updated' },
  ]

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

  const activeChips: ActiveFilterChip[] =
    activeTab !== 'all'
      ? [
          {
            id: 'status',
            field: 'Status',
            value: activeTabLabel ?? activeTab,
            onRemove: () => setActiveTab('all'),
            removeLabel: 'Remove status filter',
          },
        ]
      : []

  return (
    <div className="flex flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>{title}</PageTitle>
          <p className="sr-only">{description}</p>
        </PageHeader.Title>
        <PageHeader.Controls>
          {
          <>
            <ListFilterMenu
              label="Filter"
              activeCount={activeChips.length}
              onClear={
                activeChips.length > 0 ? () => setActiveTab('all') : undefined
              }
            >
              <FilterField label="Status" htmlFor="verification-status-filter">
                <NativeSelect
                  id="verification-status-filter"
                  aria-label="Verification status"
                  value={activeTab}
                  onChange={(e) => setActiveTab(e.target.value as TabKey)}
                  className="w-full"
                >
                  {tabs.map((tab) => (
                    <option key={tab.key} value={tab.key}>
                      {tab.label} ({tab.count})
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>
            </ListFilterMenu>
            {displayedRows.length > 0 ? (
              <ListMenuButton label="Display" contentClassName="w-60">
                <div className="flex flex-col gap-1.5">
                  <span className="text-fg-muted text-caption font-medium">
                    Density
                  </span>
                  <DensityControl value={density} onChange={setDensity} />
                </div>
              </ListMenuButton>
            ) : null}
          </>
        }
          {
          activeChips.length > 0 ? (
            <ActiveFilterChips
              chips={activeChips}
              onClearAll={() => setActiveTab('all')}
            />
          ) : undefined
        }
        </PageHeader.Controls>
      </PageHeader.Root>

      <div className="flex flex-col gap-4">
        {data.truncated && (
          <p className="text-fg-muted text-sm" role="status">
            Counts cover every criterion and check; the newest{' '}
            {data.rows.length} rows are listed.
          </p>
        )}
        <p className="text-fg-muted text-xs">
          Criteria show the Issue&apos;s newest Run as an approximate trace;
          checks belong to their Run exactly.
        </p>

        {/* Verification Table */}
      <Card aria-label="Verification records">
        <CardHeader>
          <CardDescription>
            {foldStatus && activeTab !== 'all'
              ? `All ${activeTabLabel}`
              : 'Every acceptance criterion and check traced from Issue to Run and evidence.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table density={density}>
            <TableCaption className="sr-only">Verification Traces</TableCaption>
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
                        <EmptyTitle>No verification items in this view</EmptyTitle>
                        <EmptyDescription>
                          Verification criteria and test runs will appear here
                          as work progresses.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((row) => {
                  const rowHref = row.issue
                    ? `/issues/${encodeURIComponent(row.issue.id)}`
                    : row.run
                      ? `/runs/${encodeURIComponent(row.run.id)}`
                      : `/projects/${encodeURIComponent(projectId)}/verification`
                  return (
                    <RecordTableRow key={row.id} href={rowHref}>
                      {/* Evidence & Criterion */}
                      <TableCell className="max-w-xs whitespace-normal">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-fg text-body font-medium">
                              {row.title}
                            </span>
                            {row.isGitHubEvidence && (
                              <span className="text-fg-muted text-caption inline-flex items-center gap-1">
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
                      </TableCell>

                      {/* Traces To: Issue -> Run -> Check */}
                      <TableCell className="whitespace-normal">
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
                      </TableCell>

                      {/* Status */}
                      {!foldStatus ? (
                        <TableCell>
                          {row.friendlyStatus === 'Verified' ? (
                            <span className="text-fg-muted text-small">
                              {row.friendlyStatus}
                            </span>
                          ) : (
                            <Badge tone={getTone(row.friendlyStatus)}>
                              {row.friendlyStatus}
                            </Badge>
                          )}
                        </TableCell>
                      ) : null}

                      {/* Updated Date */}
                      <TableCell className="text-fg-muted text-xs tabular-nums">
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
      </div>
    </div>
  )
}
