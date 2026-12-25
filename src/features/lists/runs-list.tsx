'use client'

import type { RunListRow } from '@876/projects/contracts'

import { DocumentTextIcon, Sparkles } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  formatTimelineDuration,
  formatUsd,
} from '@/features/delivery/components/timeline/timeline-model'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import { AgentCell, agentLabel } from './agent-cell'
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
import type { ListDefinition, ListFooter, ListPage } from './list-types'

const runHref = ({ id }: RunListRow) => `/runs/${encodeURIComponent(id)}`

const TONES: Partial<Record<RunListRow['status'], StatusTone>> = {
  planning: 'info',
  implementing: 'info',
  verifying: 'info',
  completed: 'positive',
  blocked: 'negative',
  failed: 'negative',
}
const statusOf = ({ status }: RunListRow) => ({
  label: choiceLabel('projects.runs', 'status', status),
  tone: TONES[status] ?? 'neutral',
})

const ENDED = new Set(['completed', 'failed', 'canceled'])
const isOpen = ({ status }: RunListRow) => !ENDED.has(status)

const whole = (value: number) => value.toLocaleString('en-US')
const costLabel = ({ cost }: RunListRow) =>
  cost && formatUsd(cost.amount, cost.currency)

function checksLabel({ checks: { total, failed } }: RunListRow) {
  if (total === 0) return null
  return failed > 0 ? `${failed} of ${total} failed` : whole(total)
}

const present = <Value,>(values: readonly (Value | null)[]) =>
  values.filter((value): value is Value => value !== null)
const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0)

/** What the runs on the page took together. A run without a figure adds none. */
export function runTotals(rows: readonly RunListRow[]): ListFooter {
  const durations = present(rows.map((run) => run.durationSeconds))
  const costs = present(rows.map((run) => run.cost))
  const tokens = present(rows.map((run) => run.tokens))
  const planned = sum(rows.map((run) => run.tasks.total))
  const [currency, ...otherCurrencies] = new Set(
    costs.map((cost) => cost.currency)
  )
  return {
    summary: `${rows.length} ${rows.length === 1 ? 'run' : 'runs'} on this page`,
    totals: {
      ...(durations.length > 0 && {
        duration: `Average ${formatTimelineDuration(
          Math.round(sum(durations) / durations.length)
        )}`,
      }),
      ...(currency && {
        cost:
          otherCurrencies.length > 0
            ? 'Mixed currencies'
            : `${formatUsd(sum(costs.map((cost) => cost.amount)), currency)} in all`,
      }),
      ...(tokens.length > 0 && { tokens: `${whole(sum(tokens))} tokens` }),
      ...(planned > 0 && {
        tasks: `${sum(rows.map((run) => run.tasks.completed))} of ${planned} tasks`,
      }),
    },
  }
}

const definition: ListDefinition<RunListRow> = {
  copy: {
    section: 'Runs',
    noun: 'runs',
    empty: {
      title: 'No runs yet',
      description: 'A run shows here once an agent starts work on an issue.',
    },
    noResults: { title: 'No runs match' },
    error: { title: 'Runs could not be loaded' },
  },
  searchPlaceholder: 'Search runs by title or issue…',
  recordPath: '/runs',
  href: runHref,
  isLive: isOpen,
  footer: runTotals,
  columns: (context) => ({
    run: {
      cell: (run) => (
        <RecordName
          name={run.title}
          href={runHref(run)}
          detail={run.number > 1 ? `Attempt ${run.number}` : null}
          trailing={
            run.workerCount > 0 ? (
              <span
                title={`${run.workerCount} ${run.workerCount === 1 ? 'worker' : 'workers'}`}
                className="bg-filled text-fg-muted rounded-pill shrink-0 px-1.5 py-0.5 text-[11px] leading-none tabular-nums"
              >
                +{run.workerCount}
              </span>
            ) : null
          }
        />
      ),
    },
    agent: { cell: ({ agent }) => <AgentCell agent={agent} /> },
    status: { cell: (run) => <StatusCell {...statusOf(run)} /> },
    issue: { cell: ({ issue }) => <IssueCell issue={issue} /> },
    project: {
      cell: (run) => <ProjectCell id={run.projectId} name={run.projectName} />,
    },
    started: {
      cell: ({ startedAt }) => <DateCell value={startedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    duration: {
      cell: ({ durationSeconds }) =>
        durationSeconds === null
          ? NONE
          : formatTimelineDuration(durationSeconds),
      cellClassName: 'tabular-nums',
    },
    cost: {
      cell: (run) => costLabel(run) ?? NONE,
      cellClassName: 'tabular-nums',
    },
    tokens: {
      cell: ({ tokens }) => (tokens === null ? NONE : whole(tokens)),
      cellClassName: 'tabular-nums',
    },
    owner: {
      cell: (run) => <PersonCell id={run.ownerUserId} {...context} />,
    },
    tasks: {
      cell: ({ tasks }) =>
        tasks.total === 0 ? NONE : `${tasks.completed}/${tasks.total}`,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    checks: {
      cell: (run) => (
        <span
          className={run.checks.failed > 0 ? 'text-bad-fg' : 'text-fg-muted'}
        >
          {checksLabel(run) ?? '—'}
        </span>
      ),
      cellClassName: 'tabular-nums',
    },
    pullRequests: {
      cell: ({ pullRequests }) =>
        pullRequests.length === 0 ? (
          NONE
        ) : (
          <span className="flex min-w-0 flex-wrap gap-x-2">
            {pullRequests.map((pull) => (
              <a
                key={pull.id}
                href={pull.url}
                target="_blank"
                rel="noreferrer"
                title={pull.state}
                className="text-info text-caption font-mono hover:underline"
              >
                #{pull.number}
              </a>
            ))}
          </span>
        ),
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    updated: {
      cell: ({ updatedAt }) => <DateCell value={updatedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: (run) => [
      statusOf(run).label,
      run.issue.identifier,
      agentLabel(run.agent),
      run.durationSeconds === null
        ? null
        : formatTimelineDuration(run.durationSeconds),
    ],
    meta: ({ startedAt, createdAt }) => formatDate(startedAt ?? createdAt),
  }),
  groupValue: (run, field) => {
    if (field === 'status') return run.status
    if (field === 'project') return run.projectId
    return field === 'owner' ? run.ownerUserId : null
  },
  groupLabel: (run, field, { people }) => {
    if (field === 'project') return run.projectName
    return field === 'owner'
      ? personLabel(people, run.ownerUserId, 'No owner')
      : undefined
  },
}

/** Made once: the phone keeps an action's icon with it. */
const ORGANIZATION_ACTIONS: PageAction[] = [
  {
    id: 'runs.ai-catalog',
    kind: 'link',
    href: '/runs/ai-catalog',
    label: 'AI catalogue',
    icon: <Sparkles aria-hidden="true" />,
    placement: 'overflow',
  },
  {
    id: 'runs.reports',
    kind: 'link',
    href: '/reports/runs',
    label: 'Execution reports',
    icon: <DocumentTextIcon aria-hidden="true" />,
    placement: 'overflow',
  },
]

/** Runs of the organization, or of the Project its scope names. */
export function RunsList({
  served,
  inProject = false,
}: {
  served: ServedRows<ListPage<RunListRow>>
  inProject?: boolean
}) {
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={inProject ? undefined : ORGANIZATION_ACTIONS}
    />
  )
}
