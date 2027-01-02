'use client'

import type { AutomationRunListRow } from '@876/projects/contracts'

import { RUN_ERROR_LABELS } from '@/features/automation/labels'
import { formatDay } from '@/features/finance/format-money'
import { Badge } from '@/design-system/primitives/badge'
import type { ServedRows } from '@/lib/views/view-list-request'

import { choiceLabel, NONE } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'
import { UnlessViewSays } from './unless-view-says'

const formatTime = (timestamp: number) =>
  `${formatDay(timestamp)} ${new Date(timestamp * 1000)
    .toISOString()
    .slice(11, 16)} UTC`

/** Words wrap: the list cuts a line off, and the reason ends with what to do. */
const errorReason = (code: string) =>
  RUN_ERROR_LABELS[code] ? (
    <span className="whitespace-normal">{RUN_ERROR_LABELS[code]}</span>
  ) : null

const Status = ({ run }: { run: AutomationRunListRow }) => {
  const label = choiceLabel('projects.automation-runs', 'status', run.status)
  return run.status === 'succeeded' ? (
    <span className="text-fg-muted">{label}</span>
  ) : (
    <Badge tone={run.status === 'failed' ? 'negative' : 'warning'}>
      {label}
    </Badge>
  )
}

const definition: ListDefinition<AutomationRunListRow> = {
  copy: {
    section: 'Runs',
    noun: 'runs',
    empty: { title: 'No automation runs yet' },
    noResults: { title: 'No runs match' },
    error: { title: 'Runs could not be loaded' },
  },
  searchPlaceholder: 'Search runs…',
  columns: () => ({
    started: { cell: (run) => formatTime(run.startedAt) },
    status: { cell: (run) => <Status run={run} /> },
    error: {
      cell: (run) =>
        run.errorCode
          ? (errorReason(run.errorCode) ?? (
              <span className="font-mono">{run.errorCode}</span>
            ))
          : NONE,
    },
    attempt: { cell: (run) => run.attempt },
    finished: { cell: (run) => formatTime(run.finishedAt) },
  }),
  phoneRow: () => ({
    primary: (run) => formatTime(run.startedAt),
    secondary: (run) => [
      run.errorCode && (errorReason(run.errorCode) ?? run.errorCode),
      `Attempt ${run.attempt}`,
    ],
    meta: (run) => (
      <UnlessViewSays status={run.status}>
        <Status run={run} />
      </UnlessViewSays>
    ),
  }),
}

/** When one automation rule ran, on the Runs views. */
export function AutomationRunsList({
  served,
}: {
  served: ServedRows<ListPage<AutomationRunListRow>>
}) {
  return <ListSection definition={definition} served={served} inRecord />
}
