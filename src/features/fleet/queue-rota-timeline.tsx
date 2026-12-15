'use client'

import Link from 'next/link'

import { SrTable } from '@/components/ui/dashboard/charts/sr-table'
import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'
import { formatMb } from './fleet-model'
import { formatClock } from '@876/projects/contracts'
import type {
  QueueMachineLane,
  QueueRotaModel,
  QueueRotaScale,
  QueueTimelineBlock,
} from './queue-rota-model'

const SCALE_OPTIONS: readonly { value: QueueRotaScale; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
]

const LEGEND_ITEMS = [
  { key: 'running', label: 'Running', tone: 'info' as const, hatched: false },
  { key: 'queued', label: 'Queued', tone: 'warning' as const, hatched: true },
  {
    key: 'blocked',
    label: 'Blocked',
    tone: 'negative' as const,
    hatched: true,
  },
  {
    key: 'finished',
    label: 'Finished',
    tone: 'positive' as const,
    hatched: false,
  },
] as const

function BlockPopoverBody({
  block,
  machineLabel,
  timeZone,
}: {
  block: QueueTimelineBlock
  machineLabel: string
  timeZone?: string
}) {
  return (
    <>
      <PopoverHeader>
        <div className="flex items-start justify-between gap-2">
          <PopoverTitle className="min-w-0 truncate">
            {block.label}
          </PopoverTitle>
          <Badge variant="pill" tone={block.tone}>
            {block.stateLabel}
          </Badge>
        </div>
        <p className="text-caption text-fg-muted tabular-nums">
          {machineLabel} · {formatClock(block.startAt, timeZone)} –{' '}
          {block.live ? 'Now' : formatClock(block.endAt, timeZone)} (
          {block.durationLabel})
        </p>
      </PopoverHeader>

      <dl className="text-caption grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        {block.memoryMb ? (
          <>
            <dt className="text-fg-muted">Memory</dt>
            <dd className="text-fg text-right tabular-nums">
              {formatMb(block.memoryMb)}
            </dd>
          </>
        ) : null}
        {block.accountLabel ? (
          <>
            <dt className="text-fg-muted">Account</dt>
            <dd className="text-fg truncate text-right">
              {block.accountLabel}
            </dd>
          </>
        ) : null}
        {block.orchestratorId ? (
          <>
            <dt className="text-fg-muted">Orchestrator</dt>
            <dd className="text-fg truncate text-right font-mono">
              {block.orchestratorId}
            </dd>
          </>
        ) : null}
        {block.secondaryLabel && !block.memoryMb ? (
          <>
            <dt className="text-fg-muted">Model</dt>
            <dd className="text-fg truncate text-right">
              {block.secondaryLabel}
            </dd>
          </>
        ) : null}
      </dl>

      {block.waitReason ? (
        <p className="border-line bg-panel text-caption text-fg rounded-control border px-2.5 py-1.5 break-words">
          Waiting: {block.waitReason}
        </p>
      ) : null}

      {block.executionHref || block.runHref || block.issueHref ? (
        <div className="border-divider flex flex-wrap items-center gap-2 border-t pt-2.5">
          {block.executionHref ? (
            <Link
              href={block.executionHref}
              className="text-caption text-accent-fg font-medium hover:underline"
            >
              Execution
            </Link>
          ) : null}
          {block.runHref ? (
            <Link
              href={block.runHref}
              className="text-caption text-accent-fg font-medium hover:underline"
            >
              Run
            </Link>
          ) : null}
          {block.issueHref ? (
            <Link
              href={block.issueHref}
              className="text-caption text-accent-fg font-medium hover:underline"
            >
              Issue
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

function DesktopLaneRow({
  lane,
  tickCount,
  timeZone,
}: {
  lane: QueueMachineLane
  tickCount: number
  timeZone?: string
}) {
  const tracks = lane.tracks.length > 0 ? lane.tracks : [[]]
  const countSummary = [
    lane.runningCount > 0 ? `${lane.runningCount} running` : null,
    lane.waitingCount > 0 ? `${lane.waitingCount} waiting` : null,
    lane.finishedCount > 0 ? `${lane.finishedCount} finished` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div
      data-testid="rota-lane"
      data-machine-id={lane.machineId}
      className="border-divider grid grid-cols-[11rem_minmax(0,1fr)] border-b last:border-b-0"
    >
      <div className="border-divider flex min-w-0 flex-col justify-center gap-0.5 border-r px-3.5 py-2.5">
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <span className="text-small text-fg truncate font-medium">
            {lane.label}
          </span>
          <Badge variant="dot" tone={lane.stateTone}>
            {lane.stateLabel}
          </Badge>
        </div>
        <span className="text-caption text-fg-muted truncate tabular-nums">
          {countSummary || 'Idle'}
        </span>
      </div>

      <div className="relative flex flex-col justify-center gap-1 py-2">
        {/* Background vertical gridlines aligned with ticks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid"
          style={{
            gridTemplateColumns: `repeat(${tickCount}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: tickCount }, (_, index) => (
            <div
              key={index}
              className={cn(index > 0 && 'border-divider border-l')}
            />
          ))}
        </div>

        {tracks.map((track, trackIndex) => (
          <div key={trackIndex} className="relative h-8 w-full">
            {track.map((block) => (
              <Popover key={block.id}>
                <PopoverTrigger
                  data-testid="rota-block"
                  data-status={block.status}
                  data-tone={block.tone}
                  style={{
                    left: `${block.startPercent}%`,
                    width: `${block.widthPercent}%`,
                  }}
                  aria-label={`${block.label}, ${block.stateLabel} on ${lane.label}, ${block.durationLabel}`}
                  className={cn(
                    'group hover:shadow-control absolute inset-y-0.5 flex min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-l-xs rounded-r-md border border-l-[3px] border-[var(--tone-line)] border-l-[var(--tone)] bg-[var(--tone-soft)] px-2 text-left transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)'
                  )}
                >
                  {block.hatched ? (
                    <span
                      aria-hidden="true"
                      data-tone={block.tone}
                      className="ds-hatch pointer-events-none absolute inset-0 rounded-none opacity-20"
                    />
                  ) : null}
                  {block.live ? (
                    <span
                      aria-hidden="true"
                      className="relative z-10 size-1.5 shrink-0 rounded-full bg-[var(--tone)]"
                    />
                  ) : null}
                  <span className="text-caption text-fg relative z-10 truncate font-medium">
                    {block.label}
                  </span>
                  {block.widthPercent >= 18 ? (
                    <span className="text-caption relative z-10 ml-auto shrink-0 truncate text-[var(--tone-fg)] tabular-nums">
                      {block.live ? 'Running' : block.durationLabel}
                    </span>
                  ) : null}
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 gap-3 p-3.5">
                  <BlockPopoverBody
                    block={block}
                    machineLabel={lane.label}
                    timeZone={timeZone}
                  />
                </PopoverContent>
              </Popover>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function PhoneLaneList({
  lanes,
  timeZone,
}: {
  lanes: readonly QueueMachineLane[]
  timeZone?: string
}) {
  return (
    <div
      data-testid="rota-phone-list"
      className="divide-divider divide-y md:hidden"
    >
      {lanes.map((lane) => (
        <section
          key={lane.machineId}
          aria-label={`Lane ${lane.label}`}
          className="space-y-2.5 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-small text-fg truncate font-medium">
                {lane.label}
              </h3>
              <p className="text-caption text-fg-muted tabular-nums">
                {lane.runningCount} running · {lane.waitingCount} waiting
                {lane.memoryUsedPercent !== null
                  ? ` · ${lane.memoryUsedPercent}% memory`
                  : ''}
              </p>
            </div>
            <Badge variant="pill" tone={lane.stateTone}>
              {lane.stateLabel}
            </Badge>
          </div>

          {lane.allBlocks.length === 0 ? (
            <p className="text-caption text-fg-muted">
              No executions in this window.
            </p>
          ) : (
            <ul className="space-y-2">
              {lane.allBlocks.map((block) => (
                <li
                  key={block.id}
                  data-tone={block.tone}
                  className="relative overflow-hidden rounded-l-xs rounded-r-md border border-l-[3px] border-[var(--tone-line)] border-l-[var(--tone)] bg-[var(--tone-soft)] px-3 py-2"
                >
                  {block.hatched ? (
                    <span
                      aria-hidden="true"
                      data-tone={block.tone}
                      className="ds-hatch pointer-events-none absolute inset-0 rounded-none opacity-15"
                    />
                  ) : null}
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    {block.issueHref ? (
                      <Link
                        href={block.issueHref}
                        className="text-small text-fg truncate font-medium hover:underline"
                      >
                        {block.label}
                      </Link>
                    ) : block.executionHref ? (
                      <Link
                        href={block.executionHref}
                        className="text-small text-fg truncate font-medium hover:underline"
                      >
                        {block.label}
                      </Link>
                    ) : (
                      <span className="text-small text-fg truncate font-medium">
                        {block.label}
                      </span>
                    )}
                    <Badge variant="dot" tone={block.tone}>
                      {block.stateLabel}
                    </Badge>
                  </div>
                  <p className="text-caption text-fg-muted relative z-10 mt-0.5 tabular-nums">
                    {formatClock(block.startAt, timeZone)} –{' '}
                    {block.live ? 'Now' : formatClock(block.endAt, timeZone)} ·{' '}
                    {block.durationLabel}
                    {block.secondaryLabel ? ` · ${block.secondaryLabel}` : ''}
                  </p>
                  {block.waitReason ? (
                    <p className="text-caption text-fg relative z-10 mt-1 break-words">
                      Waiting: {block.waitReason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

/**
 * Machine rota timeline modelled after f07.png on Console tokens:
 * - Desktop (`md`+): one horizontal lane per machine, worker blocks per
 *   Execution (running, queued, blocked, finished), pink current-time line,
 *   and a real capacity bar directly under the lanes.
 * - Phone (`< md`): machine lanes collapse into a stacked vertical list.
 */
export function QueueRotaTimeline({
  model,
  onScaleChange,
  onShift,
}: {
  model: QueueRotaModel
  onScaleChange: (scale: QueueRotaScale) => void
  onShift: (direction: 'previous' | 'next' | 'today') => void
}) {
  const capacityFill =
    model.capacity.memoryUsedPercent !== null
      ? model.capacity.memoryUsedPercent
      : model.capacity.totalMachines > 0
        ? Math.round(
            (model.capacity.onlineMachines / model.capacity.totalMachines) * 100
          )
        : 0

  const srRows = model.lanes.flatMap((lane) =>
    lane.allBlocks.length > 0
      ? lane.allBlocks.map((block) => [
          lane.label,
          block.label,
          block.stateLabel,
          block.durationLabel,
          block.waitReason ?? '—',
        ])
      : [[lane.label, 'Idle', lane.stateLabel, '—', '—']]
  )

  return (
    <Card
      data-slot="queue-rota-timeline"
      className="gap-0 overflow-hidden py-0"
    >
      <CardHeader className="border-divider flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <CardTitle role="heading" aria-level={2}>
              {model.windowLabel}
            </CardTitle>
            <span className="text-caption text-fg-muted">
              {model.windowSubLabel}
            </span>
          </div>
          <div
            aria-label="Timeline legend"
            className="text-caption text-fg-muted flex flex-wrap items-center gap-x-3 gap-y-1"
          >
            {LEGEND_ITEMS.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5">
                {item.hatched ? (
                  <span
                    aria-hidden="true"
                    data-tone={item.tone}
                    className="ds-hatch border-line inline-block h-2.5 w-4 rounded-xs border"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    data-tone={item.tone}
                    className="inline-block size-2 rounded-full bg-[var(--tone)]"
                  />
                )}
                {item.label}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onShift('today')}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={
                model.scale === 'week' ? 'Previous week' : 'Previous day'
              }
              onClick={() => onShift('previous')}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={model.scale === 'week' ? 'Next week' : 'Next day'}
              onClick={() => onShift('next')}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <SegmentedControl
            ariaLabel="Queue timeline range"
            options={SCALE_OPTIONS}
            value={model.scale}
            onValueChange={onScaleChange}
          />
        </div>
      </CardHeader>

      <CardContent className="px-0 py-0">
        {/* Desktop horizontal lanes */}
        <div className="hidden md:block">
          {/* Axis header */}
          <div className="border-line bg-panel grid grid-cols-[11rem_minmax(0,1fr)] border-b">
            <div className="border-divider text-caption text-fg-muted flex items-center border-r px-3.5 py-2 font-medium">
              Machines ({model.lanes.length})
            </div>
            <div
              className="relative grid"
              style={{
                gridTemplateColumns: `repeat(${model.ticks.length}, minmax(0, 1fr))`,
              }}
            >
              {model.ticks.map((tick, index) => (
                <div
                  key={tick.at}
                  className={cn(
                    'flex items-center gap-1.5 px-2 py-2',
                    index > 0 && 'border-divider border-l'
                  )}
                >
                  <span
                    className={cn(
                      'text-caption tabular-nums',
                      tick.isToday
                        ? 'bg-action text-action-fg rounded-sm px-1.5 py-0.5 font-medium'
                        : 'text-fg font-medium'
                    )}
                  >
                    {tick.label}
                  </span>
                  {tick.subLabel ? (
                    <span className="text-caption text-fg-muted">
                      {tick.subLabel}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* Machine lanes with pink current-time line overlay */}
          <div className="relative">
            {model.nowPercent !== null ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 left-[11rem] z-20"
              >
                <div
                  data-testid="rota-now-line"
                  className="bg-pink absolute inset-y-0 w-[1.5px]"
                  style={{ left: `${model.nowPercent}%` }}
                >
                  <span
                    className={cn(
                      'bg-pink text-on-tone absolute -top-2.5 rounded-sm px-1.5 py-0.5 text-[10px] leading-none font-medium whitespace-nowrap tabular-nums',
                      model.nowPercent >= 88
                        ? '-translate-x-full'
                        : model.nowPercent <= 10
                          ? 'translate-x-0'
                          : '-translate-x-1/2'
                    )}
                  >
                    {model.nowLabel}
                  </span>
                </div>
              </div>
            ) : null}

            {model.lanes.map((lane) => (
              <DesktopLaneRow
                key={lane.machineId}
                lane={lane}
                tickCount={model.ticks.length}
                timeZone={model.timeZone}
              />
            ))}
          </div>
        </div>

        {/* Phone vertical list fallback */}
        <PhoneLaneList lanes={model.lanes} timeZone={model.timeZone} />

        {/* Capacity bar under the lanes */}
        <div
          data-testid="rota-capacity-bar"
          className="border-line bg-panel grid grid-cols-1 items-center gap-2 border-t px-4 py-3 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-0 md:px-0"
        >
          <div className="flex items-baseline justify-between gap-2 md:flex-col md:items-start md:px-3.5">
            <span className="text-caption text-fg font-medium">Capacity</span>
            <span className="text-caption text-fg-muted tabular-nums">
              {model.capacity.memoryUsedPercent !== null
                ? `${model.capacity.memoryUsedPercent}% memory`
                : `${model.capacity.onlineMachines}/${model.capacity.totalMachines} online`}
            </span>
          </div>
          <div className="space-y-1.5 md:px-3.5">
            <div
              role="meter"
              aria-label="Fleet capacity"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={capacityFill}
              data-tone={model.capacity.tone}
              className="ds-meter h-2 w-full overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[var(--tone)] transition-[width]"
                style={{
                  width: `${Math.min(100, Math.max(0, capacityFill))}%`,
                }}
              />
            </div>
            <p className="text-caption text-fg-muted tabular-nums">
              {model.capacity.coverageLabel}
            </p>
          </div>
        </div>

        <SrTable
          caption="Fleet machine execution timeline"
          columns={[
            'Machine',
            'Execution',
            'Status',
            'Duration',
            'Wait reason',
          ]}
          rows={srRows}
        />
      </CardContent>
    </Card>
  )
}
