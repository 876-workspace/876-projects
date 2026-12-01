'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ProjectRunsGrouped, ProjectRunItem } from '@876/projects'
import { Badge } from '@/design-system/primitives/badge'
import { runLabel } from '@/features/delivery/lib/run-label'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { ExternalLink, Terminal, AlertCircle } from '@/components/ui/icons'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { SectionHeader } from '@/components/patterns/section'
import { Card } from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { NativeSelect } from '@/design-system/forms/native-select'

export type ProjectRunsViewProps = {
  title?: string
  description?: string
  projectId: string
  data: ProjectRunsGrouped
  currentFilters: {
    team?: string
    issue?: string
    agent?: string
  }
}

export function ProjectRunsView({
  title = 'Runs',
  description,
  projectId,
  data,
  currentFilters,
}: ProjectRunsViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()

  function updateFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (value) {
      params.set(key, value)
    } else {
      params.delete(key)
    }
    const qs = params.toString()
    router.push(
      `/projects/${encodeURIComponent(projectId)}/runs${qs ? `?${qs}` : ''}`
    )
  }

  function clearFilters() {
    router.push(`/projects/${encodeURIComponent(projectId)}/runs`)
  }

  const activeChips: ActiveFilterChip[] = []
  if (currentFilters.team) {
    const team = data.availableTeams.find((t) => t.id === currentFilters.team)
    activeChips.push({
      id: 'team',
      field: 'Team',
      value: team ? `${team.name} (${team.key})` : currentFilters.team,
      onRemove: () => updateFilter('team', ''),
      removeLabel: 'Remove team filter',
    })
  }
  if (currentFilters.issue) {
    const issue = data.availableIssues.find(
      (i) => i.id === currentFilters.issue
    )
    activeChips.push({
      id: 'issue',
      field: 'Issue',
      value: issue ? issue.identifier : currentFilters.issue,
      onRemove: () => updateFilter('issue', ''),
      removeLabel: 'Remove issue filter',
    })
  }
  if (currentFilters.agent) {
    activeChips.push({
      id: 'agent',
      field: 'Agent',
      value: currentFilters.agent,
      onRemove: () => updateFilter('agent', ''),
      removeLabel: 'Remove agent filter',
    })
  }

  return (
    <div className="flex flex-col">
      <ResourceToolbar
        title={title}
        description={description}
        controls={
          <ListFilterMenu
            label="Filter"
            activeCount={activeChips.length}
            onClear={activeChips.length > 0 ? clearFilters : undefined}
          >
            <FilterField label="Team" htmlFor="filter-team">
              <NativeSelect
                id="filter-team"
                aria-label="Team"
                value={currentFilters.team ?? ''}
                onChange={(e) => updateFilter('team', e.target.value)}
                className="w-full"
              >
                <option value="">All teams</option>
                {data.availableTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.key})
                  </option>
                ))}
              </NativeSelect>
            </FilterField>

            <FilterField label="Issue" htmlFor="filter-issue">
              <NativeSelect
                id="filter-issue"
                aria-label="Issue"
                value={currentFilters.issue ?? ''}
                onChange={(e) => updateFilter('issue', e.target.value)}
                className="w-full"
              >
                <option value="">All issues</option>
                {data.availableIssues.map((iss) => (
                  <option key={iss.id} value={iss.id}>
                    {iss.identifier}: {iss.title.slice(0, 30)}
                  </option>
                ))}
              </NativeSelect>
            </FilterField>

            <FilterField label="Agent" htmlFor="filter-agent">
              <NativeSelect
                id="filter-agent"
                aria-label="Agent"
                value={currentFilters.agent ?? ''}
                onChange={(e) => updateFilter('agent', e.target.value)}
                className="w-full"
              >
                <option value="">All agents</option>
                {data.availableAgents.map((ag) => (
                  <option key={ag} value={ag}>
                    {ag}
                  </option>
                ))}
              </NativeSelect>
            </FilterField>
          </ListFilterMenu>
        }
        filters={
          activeChips.length > 0 ? (
            <ActiveFilterChips chips={activeChips} onClearAll={clearFilters} />
          ) : undefined
        }
      />

      <div className="flex flex-col gap-8">
        {data.truncated && (
          <p className="text-fg-muted text-sm" role="status">
            More Runs exist than are shown. These are the newest Runs; narrow
            the filters to see older ones.
          </p>
        )}

      {/* Needs Attention Group */}
      {data.needsAttention.length > 0 && (
        <section
          aria-labelledby="needs-attention-heading"
          className="flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="text-danger size-4" />
            <h3
              id="needs-attention-heading"
              className="text-fg text-sm font-semibold tracking-wider uppercase"
            >
              Needs Attention ({data.needsAttention.length})
            </h3>
          </div>
          <div className="flex flex-col gap-3">
            {data.needsAttention.map((run) => (
              <RunCard key={run.id} run={run} />
            ))}
          </div>
        </section>
      )}

      {/* Active Runs Group */}
      <section
        aria-labelledby="active-runs-heading"
        className="flex flex-col gap-3"
      >
        <SectionHeader
          title="Active Runs"
          detail={`${data.active.length} in progress`}
        />
        {data.active.length === 0 ? (
          <Card className="text-fg-muted p-4 text-center text-xs">
            No active runs right now.
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {data.active.map((run) => (
              <RunCard key={run.id} run={run} />
            ))}
          </div>
        )}
      </section>

      {/* Completed Runs Group */}
      <section
        aria-labelledby="completed-runs-heading"
        className="flex flex-col gap-3"
      >
        <SectionHeader
          title="Completed Runs"
          detail={`${data.completed.length} runs finished`}
        />
        {data.completed.length === 0 ? (
          <Card className="text-fg-muted p-4 text-center text-xs">
            No completed runs.
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {data.completed.map((run) => (
              <RunCard key={run.id} run={run} />
            ))}
          </div>
        )}
      </section>

        {/* Provenance note */}
        <div className="border-line bg-filled text-fg-muted rounded-md border p-3 text-center text-xs">
          Starting a Run stays on the Issue or Plan to preserve provenance and
          traceability.
        </div>
      </div>
    </div>
  )
}

function RunCard({ run }: { run: ProjectRunItem }) {
  const isFailed =
    run.status === 'failed' ||
    run.status === 'blocked' ||
    run.failedVerificationsCount > 0

  const traceItems: TraceLinkItem[] = [
    {
      id: run.issue.id,
      kind: 'issue',
      label: run.issue.identifier,
      meta: run.issue.title.slice(0, 32),
      href: `/issues/${encodeURIComponent(run.issue.id)}`,
    },
    ...(run.verificationsCount > 0
      ? [
          {
            id: `ver:${run.id}`,
            kind: 'verification' as const,
            label: `${run.verificationsCount} ${run.verificationsCount === 1 ? 'check' : 'checks'}`,
            meta:
              run.failedVerificationsCount > 0
                ? `${run.failedVerificationsCount} failed`
                : 'passed/pending',
            href: `/runs/${encodeURIComponent(run.id)}`,
          },
        ]
      : []),
    ...run.pullRequests.map((pr): TraceLinkItem => ({
      id: pr.id,
      kind: 'pull-request',
      label: `#${pr.number}`,
      meta: pr.state,
      href: pr.url,
      external: true,
    })),
  ]

  return (
    <Card className="flex flex-col gap-3 p-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-fg truncate text-base font-semibold">
              {runLabel({
                issueIdentifier: run.issue.identifier,
                title: run.title,
                number: run.number,
              })}
            </h4>
            <Badge
              tone={
                run.status === 'completed'
                  ? 'positive'
                  : isFailed
                    ? 'negative'
                    : 'info'
              }
            >
              {run.status.slice(0, 1).toUpperCase() + run.status.slice(1)}
            </Badge>
            {run.issue.teamName && (
              <span className="border-line bg-raised text-fg-muted rounded-xs border px-1.5 py-0.5 text-xs">
                {run.issue.teamName}
              </span>
            )}
          </div>
          {run.summary && (
            <p className="text-fg-body line-clamp-2 max-w-prose text-xs">
              {run.summary}
            </p>
          )}
        </div>

        {/* Links to Session */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {run.latestExecution && (
            <Link
              href={`/delivery/agent-sessions/${encodeURIComponent(run.latestExecution.id)}`}
              className="border-line bg-raised hover:bg-filled focus-visible:outline-info text-fg inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2"
            >
              <Terminal className="text-info size-3.5" />
              <span>Session</span>
            </Link>
          )}

          <Link
            href={`/runs/${encodeURIComponent(run.id)}`}
            className="border-line bg-raised hover:bg-filled focus-visible:outline-info text-fg inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2"
          >
            <span>Run details</span>
          </Link>
        </div>
      </div>

      {/* Details Row */}
      <div className="border-line flex flex-wrap items-center justify-between gap-3 border-t pt-2.5 text-xs">
        {/* Linked Issue */}
        <div className="flex items-center gap-1.5">
          <span className="text-fg-muted">Issue:</span>
          <Link
            href={`/issues/${encodeURIComponent(run.issue.id)}`}
            className="text-info font-mono font-medium hover:underline"
          >
            {run.issue.identifier}
          </Link>
          <span className="text-fg-muted max-w-xs truncate">
            {run.issue.title}
          </span>
        </div>

        {/* Agent Info */}
        {run.latestExecution && (
          <div className="text-fg-muted flex items-center gap-1.5">
            <span>Agent:</span>
            <span className="text-fg font-mono font-medium">
              {run.latestExecution.agentKey || run.latestExecution.actorKind}
            </span>
          </div>
        )}

        {/* Linked PRs */}
        {run.pullRequests.length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-fg-muted">PR:</span>
            {run.pullRequests.map((pr) => (
              <a
                key={pr.id}
                href={pr.url}
                target="_blank"
                rel="noreferrer"
                className="border-line bg-raised hover:bg-filled focus-visible:outline-info text-info inline-flex min-h-[36px] items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-xs hover:underline focus-visible:outline-2"
              >
                <span>#{pr.number}</span>
                <span
                  className={`rounded-xs px-1 text-[10px] font-semibold uppercase ${
                    pr.state === 'merged'
                      ? 'bg-violet-soft text-violet-fg'
                      : pr.state === 'closed'
                        ? 'bg-bad-soft text-bad-fg'
                        : 'bg-good-soft text-good-fg'
                  }`}
                >
                  {pr.state}
                </span>
                <ExternalLink className="size-3" />
              </a>
            ))}
          </div>
        )}
      </div>

      <TracesToSection items={traceItems} compact />
    </Card>
  )
}
