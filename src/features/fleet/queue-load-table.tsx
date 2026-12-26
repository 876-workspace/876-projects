'use client'

import { useState } from 'react'

import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { completeColumns } from '@/design-system/data/complete-table'
import { DataTable } from '@/design-system/data/data-table'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { Badge } from '@/design-system/primitives/badge'
import { formatMb } from './fleet-model'
import type { AccountLoadRow, MachineLoadRow } from './queue-rota-model'

type LoadTab = 'machines' | 'accounts'

const LOAD_TAB_OPTIONS: readonly { value: LoadTab; label: string }[] = [
  { value: 'machines', label: 'By machine' },
  { value: 'accounts', label: 'By account' },
]

function InlineMeter({
  percent,
  tone,
  label,
}: {
  percent: number | null
  tone: MachineLoadRow['barTone']
  label: string
}) {
  if (percent === null) {
    return <span className="text-fg-muted">—</span>
  }
  const clamped = Math.min(100, Math.max(0, percent))
  return (
    <div className="flex items-center gap-2.5">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        data-tone={tone}
        className="ds-meter h-1.5 w-20 shrink-0 overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-[var(--tone)]"
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="text-small text-fg tabular-nums">{clamped}%</span>
    </div>
  )
}

const NONE = <span className="text-fg-muted">—</span>

// Made once, so the live refresh keeps the focus and an open menu in place.
const machineColumns = completeColumns<MachineLoadRow>([
  {
    id: 'machine',
    label: 'Machine',
    value: ({ label }) => label,
    cell: ({ label, stateLabel, stateTone }) => (
      <span className="flex items-center gap-2">
        <span className="text-fg">{label}</span>
        <Badge variant="dot" tone={stateTone}>
          {stateLabel}
        </Badge>
      </span>
    ),
  },
  {
    id: 'memory',
    label: 'Memory',
    value: ({ barPercent }) => barPercent,
    cell: (row) => (
      <span className="flex flex-col gap-0.5">
        <InlineMeter
          percent={row.barPercent}
          tone={row.barTone}
          label={`Memory used on ${row.label}`}
        />
        {row.memoryDetail !== '—' ? (
          <span className="ds-cell-meta tabular-nums">{row.memoryDetail}</span>
        ) : null}
      </span>
    ),
  },
  {
    id: 'running',
    label: 'Running',
    align: 'right',
    value: ({ running }) => running,
    cell: ({ running }) => running,
    cellClassName: 'tabular-nums',
  },
  {
    id: 'waiting',
    label: 'Waiting',
    align: 'right',
    value: ({ waiting }) => waiting,
    cell: ({ waiting }) =>
      waiting > 0 ? (
        <span className="text-warn-fg font-medium">{waiting}</span>
      ) : (
        <span className="text-fg-muted">0</span>
      ),
    cellClassName: 'tabular-nums',
  },
  {
    id: 'finished',
    label: 'Finished',
    align: 'right',
    value: ({ finished }) => finished,
    cell: ({ finished }) => finished,
    cellClassName: 'text-fg-muted tabular-nums',
  },
  {
    id: 'reserved',
    label: 'Reserved',
    align: 'right',
    value: ({ reservedMb }) => reservedMb,
    cell: ({ reservedMb }) => (reservedMb > 0 ? formatMb(reservedMb) : '—'),
    cellClassName: 'text-fg-muted tabular-nums',
  },
  {
    id: 'pressure',
    label: 'Pressure',
    align: 'right',
    value: ({ pressurePercent }) => pressurePercent,
    cell: ({ pressurePercent, pressureLabel }) =>
      pressurePercent === null ? (
        NONE
      ) : (
        <Badge
          variant="dot"
          tone={pressureLabel === 'High' ? 'warning' : 'positive'}
        >
          {Math.round(pressurePercent)}%
        </Badge>
      ),
    cellClassName: 'tabular-nums',
  },
])
const machineRow: PhoneRowDefinition<MachineLoadRow> = {
  key: ({ machineId }) => machineId,
  primary: ({ label }) => label,
  secondary: ({ stateLabel, running, waiting, memoryDetail }) => [
    stateLabel,
    `${running} running`,
    waiting > 0 ? `${waiting} waiting` : null,
    memoryDetail === '—' ? null : memoryDetail,
  ],
  meta: ({ barPercent }) => (barPercent === null ? null : `${barPercent}%`),
}

const requestsLabel = ({ activeRequests, waitingRequests }: AccountLoadRow) =>
  activeRequests + waitingRequests === 0
    ? null
    : `${activeRequests} active${waitingRequests > 0 ? ` · ${waitingRequests} waiting` : ''}`

const accountColumns = completeColumns<AccountLoadRow>([
  {
    id: 'account',
    label: 'Account',
    value: ({ label }) => label,
    cell: ({ label, providerKey }) => (
      <>
        <span className="text-fg">{label}</span>
        {providerKey ? (
          <span className="ds-cell-meta">{providerKey}</span>
        ) : null}
      </>
    ),
  },
  {
    id: 'quota',
    label: 'Quota used',
    value: ({ usedPercent }) => usedPercent,
    cell: (row) => (
      <InlineMeter
        percent={row.usedPercent}
        tone={row.barTone}
        label={`Quota used on ${row.label}`}
      />
    ),
  },
  {
    id: 'window',
    label: 'Window',
    cell: ({ windowLabel, resetText }) =>
      windowLabel ? (
        <>
          <span>{windowLabel}</span>
          {resetText ? (
            <span className="ds-cell-meta">Resets in {resetText}</span>
          ) : null}
        </>
      ) : (
        '—'
      ),
    cellClassName: 'text-fg-muted tabular-nums',
  },
  {
    id: 'status',
    label: 'Status',
    value: ({ status }) => status,
    cell: ({ status, statusTone }) => (
      <Badge variant="dot" tone={statusTone}>
        {status}
      </Badge>
    ),
  },
  {
    id: 'machines',
    label: 'Machines',
    align: 'right',
    value: ({ machineCount }) => machineCount,
    cell: ({ machineCount }) => (machineCount > 0 ? machineCount : '—'),
    cellClassName: 'text-fg-muted tabular-nums',
  },
  {
    id: 'requests',
    label: 'Requests',
    align: 'right',
    value: ({ activeRequests, waitingRequests }) =>
      activeRequests + waitingRequests,
    cell: (row) => requestsLabel(row) ?? NONE,
    cellClassName: 'tabular-nums',
  },
])
const accountRow: PhoneRowDefinition<AccountLoadRow> = {
  key: ({ accountRef }) => accountRef,
  primary: ({ label }) => label,
  secondary: (row) => [
    row.status,
    row.windowLabel,
    row.resetText ? `Resets in ${row.resetText}` : null,
    requestsLabel(row),
  ],
  meta: ({ usedPercent }) => (usedPercent === null ? null : `${usedPercent}%`),
}

/** How busy each machine or account is now. Every row is here, so it sorts. */
export function QueueLoadTable({
  machineLoad,
  accountLoad,
}: {
  machineLoad: readonly MachineLoadRow[]
  accountLoad: readonly AccountLoadRow[]
}) {
  const [tab, setTab] = useState<LoadTab>('machines')
  const showAccountTab = accountLoad.length > 0
  const activeTab: LoadTab = showAccountTab ? tab : 'machines'

  return (
    <Card data-slot="queue-load-table">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle role="heading" aria-level={2}>
          Fleet load
        </CardTitle>
        {showAccountTab ? (
          <SegmentedControl
            ariaLabel="Load table dimension"
            options={LOAD_TAB_OPTIONS}
            value={activeTab}
            onValueChange={setTab}
          />
        ) : null}
      </CardHeader>

      <CardContent className="px-0 pb-2">
        {activeTab === 'machines' ? (
          machineLoad.length === 0 ? (
            <p className="text-small text-fg-muted px-card pb-4">
              No machines reported.
            </p>
          ) : (
            <DataTable
              caption="Load by machine"
              density="compact"
              columns={machineColumns}
              data={[...machineLoad]}
              getRowId={({ machineId }) => machineId}
              phoneRow={machineRow}
            />
          )
        ) : (
          <DataTable
            caption="Load by account"
            density="compact"
            columns={accountColumns}
            data={[...accountLoad]}
            getRowId={({ accountRef }) => accountRef}
            phoneRow={accountRow}
          />
        )}
      </CardContent>
    </Card>
  )
}
