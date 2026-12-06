'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SrTable } from '@/components/ui/dashboard/charts/sr-table'
import { XCircle } from '@/components/ui/icons'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'
import {
  BAR_KIND_META,
  TIMELINE_SR_COLUMNS,
  costBasisLabel,
  formatCompactNumber,
  formatTimelineDuration,
  formatUsd,
  statusBadgeTone,
  type AgentTimelineData,
  type TimelineBar,
  type TimelineLane,
} from './timeline-model.js'

export type AgentTimelineProps = {
  data: AgentTimelineData
  selectedLaneId: string | null
  selectedBarId: string | null
  onSelectLane: (laneId: string) => void
  onSelectBar: (bar: TimelineBar) => void
  /** Highlight which execution owns the current route when rendered on Execution detail. */
  currentExecutionId?: string | null
  className?: string
}

type InspectedBar = {
  bar: TimelineBar
  lane: TimelineLane
  laneIndex: number
  anchorPercent: number
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function barPosition(
  bar: TimelineBar,
  domainStart: number,
  totalDurationSeconds: number
) {
  const startPct = clampPercent(
    ((bar.startAt - domainStart) / totalDurationSeconds) * 100
  )
  const rawWidth =
    ((Math.max(bar.endAt, bar.startAt) - bar.startAt) / totalDurationSeconds) *
    100
  const maxWidth = Math.max(0, 100 - startPct)
  const widthPct = Math.min(maxWidth, Math.max(rawWidth, 1.5))
  return { startPct, widthPct }
}

/**
 * Multi-lane Agent timeline modelled after f01.png on Console tokens.
 * - Desktop (`md` and up): horizontal lanes, positioned bars, delegation
 *   hairlines, legend, time axis, live "now" marker, keyboard navigation, and
 *   hover/focus inspector card.
 * - Phone (`< md`): vertical list of selectable lanes with stacked bar items.
 * - Always includes an `<SrTable>` screen-reader equivalent.
 */
export function AgentTimeline({
  data,
  selectedLaneId,
  selectedBarId,
  onSelectLane,
  onSelectBar,
  currentExecutionId = null,
  className,
}: AgentTimelineProps) {
  const [inspected, setInspected] = useState<InspectedBar | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressNextFocusRef = useRef<string | null>(null)
  const barButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  useEffect(() => cancelClose, [cancelClose])

  const scheduleClose = useCallback(() => {
    cancelClose()
    closeTimerRef.current = setTimeout(() => {
      setInspected(null)
    }, 120)
  }, [cancelClose])

  const openInspector = useCallback(
    (bar: TimelineBar, lane: TimelineLane, laneIndex: number) => {
      cancelClose()
      const { startPct, widthPct } = barPosition(
        bar,
        data.domainStart,
        data.totalDurationSeconds
      )
      setInspected({
        bar,
        lane,
        laneIndex,
        anchorPercent: Math.min(82, Math.max(18, startPct + widthPct / 2)),
      })
    },
    [cancelClose, data.domainStart, data.totalDurationSeconds]
  )

  const handleBarKeyDown = useCallback(
    (
      event: React.KeyboardEvent<HTMLButtonElement>,
      laneIndex: number,
      barIndex: number,
      bar: TimelineBar
    ) => {
      const lane = data.lanes[laneIndex]
      if (!lane) return

      if (event.key === 'Escape') {
        event.preventDefault()
        cancelClose()
        setInspected(null)
        return
      }
      if (event.key === 'ArrowRight') {
        const nextBar = lane.bars[barIndex + 1]
        if (nextBar) {
          event.preventDefault()
          barButtonRefs.current.get(nextBar.id)?.focus()
        }
        return
      }
      if (event.key === 'ArrowLeft') {
        const prevBar = lane.bars[barIndex - 1]
        if (prevBar) {
          event.preventDefault()
          barButtonRefs.current.get(prevBar.id)?.focus()
        }
        return
      }
      if (event.key === 'ArrowDown') {
        for (let i = laneIndex + 1; i < data.lanes.length; i++) {
          const targetBar = data.lanes[i]?.bars[0]
          if (targetBar) {
            event.preventDefault()
            barButtonRefs.current.get(targetBar.id)?.focus()
            return
          }
        }
        return
      }
      if (event.key === 'ArrowUp') {
        for (let i = laneIndex - 1; i >= 0; i--) {
          const targetBar = data.lanes[i]?.bars[0]
          if (targetBar) {
            event.preventDefault()
            barButtonRefs.current.get(targetBar.id)?.focus()
            return
          }
        }
        return
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        onSelectBar(bar)
      }
    },
    [cancelClose, data.lanes, onSelectBar]
  )

  const subtitleParts = useMemo(() => {
    const parts: string[] = []
    if (data.lanes.length > 0) {
      parts.push(
        `${data.lanes.length} ${data.lanes.length === 1 ? 'agent' : 'agents'}`
      )
      parts.push(formatTimelineDuration(data.totalDurationSeconds))
    }
    if (data.totalTokens !== null) {
      parts.push(`${formatCompactNumber(data.totalTokens)} tokens`)
    }
    const cost =
      data.costBasis === 'unknown'
        ? null
        : formatUsd(data.totalCostUsd, data.costCurrency)
    if (cost) {
      const suffix =
        data.costBasis === 'api-equivalent' || data.costBasis === 'mixed'
          ? ` ${costBasisLabel(data.costBasis)}`
          : ''
      parts.push(`${cost}${suffix}`)
    }
    return parts
  }, [data])

  const laneIndexById = useMemo(
    () => new Map(data.lanes.map((lane, index) => [lane.id, index])),
    [data.lanes]
  )

  return (
    <Card
      data-slot="agent-timeline"
      className={cn('relative overflow-visible', className)}
    >
      <CardHeader className="gap-3 sm:flex sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle role="heading" aria-level={2}>
              Agent timeline
            </CardTitle>
            {data.isLive ? (
              <Badge variant="pill" tone="info">
                Live
              </Badge>
            ) : null}
          </div>
          {subtitleParts.length > 0 ? (
            <p className="text-caption text-fg-muted tabular-nums">
              {subtitleParts.join(' · ')}
            </p>
          ) : null}
        </div>

        {data.legendKinds.length > 0 ? (
          <div
            aria-label="Timeline legend"
            className="text-caption text-fg-muted flex flex-wrap items-center gap-x-3.5 gap-y-1.5"
          >
            {data.legendKinds.map((kind) => {
              const meta = BAR_KIND_META[kind]
              return (
                <span key={kind} className="inline-flex items-center gap-1.5">
                  {meta.hatched ? (
                    <span
                      aria-hidden="true"
                      data-tone="neutral"
                      className="ds-hatch border-line inline-block h-2.5 w-4 rounded-xs border"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      data-tone={meta.tone}
                      className="inline-block h-2.5 w-3.5 rounded-xs border border-(--tone-line) bg-(--tone-soft)"
                    />
                  )}
                  <span>{meta.label}</span>
                </span>
              )
            })}
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {data.lanes.length === 0 ? (
          <p className="text-small text-fg-muted py-4">
            No agent executions recorded for this run yet.
          </p>
        ) : (
          <>
            {/* Desktop multi-lane Gantt timeline (md and wider) */}
            <div className="relative hidden md:block">
              <div className="relative flex flex-col">
                {/* Lanes */}
                {data.lanes.map((lane, laneIndex) => {
                  const selected = lane.id === selectedLaneId
                  const isCurrentRoute = lane.id === currentExecutionId
                  const parentIdx = lane.parentExecutionId
                    ? laneIndexById.get(lane.parentExecutionId)
                    : undefined
                  const spawnPercent =
                    parentIdx !== undefined && lane.startAt !== null
                      ? clampPercent(
                          ((lane.startAt - data.domainStart) /
                            data.totalDurationSeconds) *
                            100
                        )
                      : null

                  return (
                    <div
                      key={lane.id}
                      role="group"
                      aria-label={`${lane.name} (${lane.harnessName} · ${lane.modelName})`}
                      data-lane-id={lane.id}
                      data-selected={selected ? 'true' : undefined}
                      className={cn(
                        'border-divider relative flex items-center gap-3 border-b py-2 transition-colors last:border-b-0',
                        selected && 'bg-raised rounded-row -mx-2 px-2',
                        inspected?.laneIndex === laneIndex && 'z-30'
                      )}
                    >
                      {/* Lane label column */}
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onSelectLane(lane.id)}
                        className="group/lane flex w-48 shrink-0 flex-col gap-0.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) lg:w-56"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            data-tone={lane.tone}
                            className="size-2 shrink-0 rounded-full bg-(--tone)"
                          />
                          <span className="text-small text-fg min-w-0 truncate font-medium group-hover/lane:underline">
                            {lane.name}
                          </span>
                          {isCurrentRoute ? (
                            <span className="text-caption text-accent-fg shrink-0 font-medium">
                              Current
                            </span>
                          ) : null}
                        </span>
                        <span className="text-caption text-fg-muted flex min-w-0 items-center gap-1.5 pl-4">
                          <AiBrandIcon
                            iconKey={lane.modelIconKey ?? lane.harnessIconKey}
                            name={lane.modelName}
                            size={14}
                          />
                          <span
                            className="min-w-0 truncate"
                            title={`${lane.harnessName} · ${lane.modelName}`}
                          >
                            {lane.harnessName} · {lane.modelName}
                          </span>
                        </span>
                      </button>

                      {/* Lane track */}
                      <div className="relative h-9 min-w-0 flex-1">
                        {/* Vertical tick gridlines */}
                        {data.ticks.map((tick) => (
                          <span
                            key={tick.percent}
                            aria-hidden="true"
                            className="bg-divider pointer-events-none absolute inset-y-0 w-px"
                            style={{ left: `${tick.percent}%` }}
                          />
                        ))}

                        {/* Subtle delegation spawn hairline */}
                        {spawnPercent !== null ? (
                          <span
                            aria-hidden="true"
                            className="border-line-strong pointer-events-none absolute -top-2 bottom-1/2 w-2 rounded-bl-sm border-b border-l"
                            style={{ left: `${spawnPercent}%` }}
                          />
                        ) : null}

                        {/* Bars */}
                        {lane.bars.map((bar, barIndex) => {
                          const { startPct, widthPct } = barPosition(
                            bar,
                            data.domainStart,
                            data.totalDurationSeconds
                          )
                          const isSelectedBar = bar.id === selectedBarId
                          const isInspectedBar = inspected?.bar.id === bar.id
                          const barCost = formatUsd(bar.costUsd)
                          const barAriaParts = [
                            `${lane.name}: ${bar.title}`,
                            bar.status,
                            formatTimelineDuration(bar.durationSeconds),
                            bar.estimated ? 'estimated' : null,
                            bar.totalTokens !== null
                              ? `${formatCompactNumber(bar.totalTokens)} tokens`
                              : null,
                            barCost,
                          ].filter(Boolean)

                          return (
                            <button
                              key={bar.id}
                              ref={(node) => {
                                if (node) barButtonRefs.current.set(bar.id, node)
                                else barButtonRefs.current.delete(bar.id)
                              }}
                              type="button"
                              data-bar-id={bar.id}
                              data-bar-kind={bar.kind}
                              data-hatched={bar.hatched ? 'true' : undefined}
                              data-tone={bar.tone}
                              aria-label={barAriaParts.join(', ')}
                              onClick={() => onSelectBar(bar)}
                              onMouseEnter={() =>
                                openInspector(bar, lane, laneIndex)
                              }
                              onMouseLeave={scheduleClose}
                              onFocus={() => {
                                if (suppressNextFocusRef.current === bar.id) {
                                  suppressNextFocusRef.current = null
                                  return
                                }
                                openInspector(bar, lane, laneIndex)
                              }}
                              onBlur={scheduleClose}
                              onKeyDown={(event) =>
                                handleBarKeyDown(event, laneIndex, barIndex, bar)
                              }
                              style={{
                                left: `${startPct}%`,
                                width: `${widthPct}%`,
                              }}
                              className={cn(
                                'absolute top-1 bottom-1 flex min-w-2 items-center gap-1 overflow-hidden rounded-sm border px-1.5 text-left transition-[box-shadow,border-color,transform] outline-none focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                                bar.hatched
                                  ? bar.kind === 'waiting'
                                    ? 'border-line bg-track/50 text-fg-muted'
                                    : 'border-(--tone-line) bg-panel text-(--tone-fg)'
                                  : 'border-(--tone-line) bg-(--tone-soft) text-(--tone-fg)',
                                (isSelectedBar || isInspectedBar) &&
                                  'z-10 border-(--tone) shadow-control'
                              )}
                            >
                              {bar.hatched ? (
                                <span
                                  aria-hidden="true"
                                  data-tone={
                                    bar.kind === 'waiting' &&
                                    bar.tone === 'neutral'
                                      ? 'neutral'
                                      : bar.estimated
                                        ? 'estimate'
                                        : bar.tone
                                  }
                                  className="ds-hatch pointer-events-none absolute inset-0 rounded-none opacity-70"
                                />
                              ) : null}
                              {bar.kind === 'failed' ? (
                                <XCircle
                                  aria-hidden="true"
                                  className="relative z-10 size-3 shrink-0"
                                />
                              ) : null}
                              <span className="text-caption relative z-10 min-w-0 truncate font-medium">
                                {bar.title}
                              </span>
                            </button>
                          )
                        })}

                        {/* Live "now" vertical line inside each track */}
                        {data.isLive && data.nowPercent !== null ? (
                          <span
                            aria-hidden="true"
                            data-slot="timeline-now-line"
                            className="bg-accent-solid pointer-events-none absolute -top-2 -bottom-2 z-10 w-0.5"
                            style={{ left: `${data.nowPercent}%` }}
                          />
                        ) : null}

                        {/* Hover / Focus Inspector Card anchored to the inspected lane track */}
                        {inspected && inspected.laneIndex === laneIndex ? (
                          <div
                            role="region"
                            aria-label={`Details for ${inspected.bar.title}`}
                            data-slot="timeline-hover-card"
                            onMouseEnter={cancelClose}
                            onMouseLeave={scheduleClose}
                            onFocus={cancelClose}
                            onBlur={scheduleClose}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') {
                                event.preventDefault()
                                cancelClose()
                                const barId = inspected.bar.id
                                suppressNextFocusRef.current = barId
                                setInspected(null)
                                barButtonRefs.current.get(barId)?.focus()
                              }
                            }}
                            style={{
                              left: `${inspected.anchorPercent}%`,
                            }}
                            className="bg-raised border-line shadow-pop rounded-panel absolute top-full z-30 mt-2 w-72 max-w-[calc(100%-0.5rem)] -translate-x-1/2 border p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-small text-fg truncate font-medium">
                                  {inspected.bar.title}
                                </p>
                                <p className="text-caption text-fg-muted truncate">
                                  {inspected.lane.name} ·{' '}
                                  {BAR_KIND_META[inspected.bar.kind].label}
                                </p>
                              </div>
                              <Badge
                                variant="pill"
                                tone={statusBadgeTone(inspected.bar.status)}
                              >
                                <span className="capitalize">
                                  {inspected.bar.status.replaceAll('-', ' ')}
                                </span>
                              </Badge>
                            </div>

                            {inspected.bar.detail ? (
                              <p className="text-caption text-fg-body mt-2 line-clamp-2">
                                {inspected.bar.detail}
                              </p>
                            ) : null}

                            <dl className="border-divider text-caption mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 tabular-nums">
                              <div>
                                <dt className="sr-only">Duration</dt>
                                <dd className="text-fg font-medium">
                                  {formatTimelineDuration(
                                    inspected.bar.durationSeconds
                                  )}
                                  {inspected.bar.estimated ? ' (est.)' : ''}
                                </dd>
                              </div>
                              {inspected.bar.totalTokens !== null ? (
                                <div>
                                  <dt className="sr-only">Tokens</dt>
                                  <dd className="text-fg-muted">
                                    {formatCompactNumber(
                                      inspected.bar.totalTokens
                                    )}{' '}
                                    tokens
                                  </dd>
                                </div>
                              ) : null}
                              {formatUsd(inspected.bar.costUsd) ? (
                                <div>
                                  <dt className="sr-only">Cost</dt>
                                  <dd className="text-fg-muted">
                                    {formatUsd(inspected.bar.costUsd)}
                                  </dd>
                                </div>
                              ) : null}
                              {inspected.lane.id !== currentExecutionId ? (
                                <div className="ml-auto">
                                  <Link
                                    href={`/runs/executions/${encodeURIComponent(inspected.lane.id)}`}
                                    className="text-accent-fg rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:outline-none"
                                  >
                                    Execution
                                  </Link>
                                </div>
                              ) : null}
                            </dl>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )
                })}

                {/* Live "now" marker badge & Time axis */}
                <div className="mt-2 flex items-center gap-3">
                  <div className="w-48 shrink-0 lg:w-56" />
                  <div
                    aria-label="Timeline time axis"
                    className="relative h-6 min-w-0 flex-1"
                  >
                    {data.ticks.map((tick, index) => {
                      const collidesWithNow =
                        data.isLive &&
                        data.nowPercent !== null &&
                        Math.abs(tick.percent - data.nowPercent) < 12
                      if (collidesWithNow) return null
                      return (
                        <span
                          key={tick.percent}
                          style={{ left: `${tick.percent}%` }}
                          className={cn(
                            'text-caption text-fg-faint absolute top-0.5 tabular-nums',
                            index === 0
                              ? 'translate-x-0'
                              : index === data.ticks.length - 1
                                ? '-translate-x-full'
                                : '-translate-x-1/2'
                          )}
                        >
                          {tick.label}
                        </span>
                      )
                    })}

                    {data.isLive && data.nowPercent !== null ? (
                      <span
                        data-slot="timeline-now-marker"
                        style={{ left: `${data.nowPercent}%` }}
                        className={cn(
                          'bg-accent-solid text-on-accent text-caption rounded-pill absolute -top-1 px-2 py-0.5 font-medium whitespace-nowrap tabular-nums shadow-control',
                          data.nowPercent >= 88
                            ? '-translate-x-full'
                            : data.nowPercent <= 12
                              ? 'translate-x-0'
                              : '-translate-x-1/2'
                        )}
                      >
                        Now · {formatTimelineDuration(data.totalDurationSeconds)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            {/* Phone view (< md): vertical list of lanes */}
            <div
              data-slot="agent-timeline-phone"
              className="flex flex-col gap-2.5 md:hidden"
            >
              {data.lanes.map((lane) => {
                const selected = lane.id === selectedLaneId
                return (
                  <div
                    key={lane.id}
                    data-lane-id={lane.id}
                    data-selected={selected ? 'true' : undefined}
                    className={cn(
                      'border-line rounded-panel flex flex-col gap-2 border p-3 transition-colors',
                      selected
                        ? 'bg-raised border-accent-line shadow-control'
                        : 'bg-panel'
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectLane(lane.id)}
                      className="flex w-full items-start justify-between gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            data-tone={lane.tone}
                            className="size-2 shrink-0 rounded-full bg-(--tone)"
                          />
                          <span className="text-body text-fg truncate font-medium">
                            {lane.name}
                          </span>
                        </div>
                        <p className="text-caption text-fg-muted mt-0.5 flex items-center gap-1.5 pl-4">
                          <AiBrandIcon
                            iconKey={lane.modelIconKey ?? lane.harnessIconKey}
                            name={lane.modelName}
                            size={14}
                          />
                          <span className="truncate">
                            {lane.harnessName} · {lane.modelName}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge
                          variant="dot"
                          tone={statusBadgeTone(lane.status)}
                        >
                          <span className="capitalize">
                            {lane.status.replaceAll('-', ' ')}
                          </span>
                        </Badge>
                        {lane.durationSeconds !== null ? (
                          <span className="text-caption text-fg-muted tabular-nums">
                            {formatTimelineDuration(lane.durationSeconds)}
                          </span>
                        ) : null}
                      </div>
                    </button>

                    {lane.bars.length > 0 ? (
                      <ul className="border-divider flex flex-col gap-1.5 border-t pt-2">
                        {lane.bars.map((bar) => (
                          <li key={bar.id}>
                            <button
                              type="button"
                              aria-pressed={bar.id === selectedBarId}
                              onClick={() => onSelectBar(bar)}
                              className={cn(
                                'hover:bg-hover flex w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                                bar.id === selectedBarId &&
                                  'bg-hover font-medium'
                              )}
                            >
                              {bar.hatched ? (
                                <span
                                  aria-hidden="true"
                                  data-tone={
                                    bar.tone === 'neutral'
                                      ? 'neutral'
                                      : 'estimate'
                                  }
                                  className="ds-hatch border-line h-2.5 w-3.5 shrink-0 rounded-xs border"
                                />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  data-tone={bar.tone}
                                  className="size-2.5 shrink-0 rounded-full bg-(--tone)"
                                />
                              )}
                              <span className="text-small text-fg min-w-0 flex-1 truncate">
                                {bar.title}
                              </span>
                              <span className="text-caption text-fg-muted shrink-0 tabular-nums">
                                {formatTimelineDuration(bar.durationSeconds)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                )
              })}

              {data.isLive ? (
                <p className="text-caption text-accent-fg font-medium tabular-nums">
                  Live · {formatTimelineDuration(data.totalDurationSeconds)}{' '}
                  elapsed
                </p>
              ) : null}
            </div>
          </>
        )}

        {/* Screen-reader table equivalent (Console charts rule) */}
        <SrTable
          caption="Agent timeline"
          columns={TIMELINE_SR_COLUMNS}
          rows={data.srTableRows}
        />
      </CardContent>
    </Card>
  )
}
