'use client'

import { useState } from 'react'

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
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

/** Load breakdown per machine or per account with Console inline bars (f07.png). */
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
            <Table density="compact" aria-label="Load by machine">
              <TableHeader>
                <TableRow>
                  <TableHead>Machine</TableHead>
                  <TableHead>Memory</TableHead>
                  <TableHead className="text-right">Running</TableHead>
                  <TableHead className="text-right">Waiting</TableHead>
                  <TableHead className="text-right">Finished</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Pressure</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {machineLoad.map((row) => (
                  <TableRow key={row.machineId} data-testid="load-machine-row">
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="text-fg font-medium">{row.label}</span>
                        <Badge variant="dot" tone={row.stateTone}>
                          {row.stateLabel}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <InlineMeter
                          percent={row.barPercent}
                          tone={row.barTone}
                          label={`Memory used on ${row.label}`}
                        />
                        {row.memoryDetail !== '—' ? (
                          <span className="ds-cell-meta tabular-nums">
                            {row.memoryDetail}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.running}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.waiting > 0 ? (
                        <span className="text-warn-fg font-medium">
                          {row.waiting}
                        </span>
                      ) : (
                        <span className="text-fg-muted">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-fg-muted text-right tabular-nums">
                      {row.finished}
                    </TableCell>
                    <TableCell className="text-fg-muted text-right tabular-nums">
                      {row.reservedMb > 0 ? formatMb(row.reservedMb) : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.pressurePercent !== null ? (
                        <Badge
                          variant="dot"
                          tone={
                            row.pressureLabel === 'High'
                              ? 'warning'
                              : 'positive'
                          }
                        >
                          {Math.round(row.pressurePercent)}%
                        </Badge>
                      ) : (
                        <span className="text-fg-muted">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        ) : (
          <Table density="compact" aria-label="Load by account">
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Quota used</TableHead>
                <TableHead>Window</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Machines</TableHead>
                <TableHead className="text-right">Requests</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accountLoad.map((row) => (
                <TableRow key={row.accountRef} data-testid="load-account-row">
                  <TableCell>
                    <span className="text-fg font-medium">{row.label}</span>
                    {row.providerKey ? (
                      <span className="ds-cell-meta">{row.providerKey}</span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <InlineMeter
                      percent={row.usedPercent}
                      tone={row.barTone}
                      label={`Quota used on ${row.label}`}
                    />
                  </TableCell>
                  <TableCell className="text-fg-muted tabular-nums">
                    {row.windowLabel ? (
                      <>
                        <span>{row.windowLabel}</span>
                        {row.resetText ? (
                          <span className="ds-cell-meta">
                            Resets in {row.resetText}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="dot" tone={row.statusTone}>
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-fg-muted text-right tabular-nums">
                    {row.machineCount > 0 ? row.machineCount : '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.activeRequests + row.waitingRequests > 0 ? (
                      <span>
                        {row.activeRequests} active
                        {row.waitingRequests > 0
                          ? ` · ${row.waitingRequests} waiting`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
