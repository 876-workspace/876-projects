'use client'

import type {
  ProgressDimension,
  ProgressDrilldownItem,
  ProjectProgress,
  ProjectProgressHistory,
} from '@876/projects/project-progress'
import Link from 'next/link'
import { useState } from 'react'

import { formatRatio } from './overview-model.js'
import { projectOverviewClient } from './project-client.js'
import {
  InsightProgress,
  InsightTile,
  InsightZeroSummary,
} from '@/design-system/insights'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Button } from '@/design-system/primitives/button'

type Open = {
  dimension: ProgressDimension
  bucket: string
  title: string
}

function itemHref(item: ProgressDrilldownItem): string | null {
  if (item.kind === 'issue') return `/issues/${encodeURIComponent(item.id)}`
  if (item.kind === 'run') return `/runs/${encodeURIComponent(item.id)}`
  if (item.issueId) return `/issues/${encodeURIComponent(item.issueId)}`
  return null
}

/** Lists the records behind one count, from `progress.drilldown`. */
export function DrilldownDialog({
  projectId,
  target,
  onClose,
}: {
  projectId: string
  target: Open | null
  onClose: () => void
}) {
  const [state, setState] = useState<{
    key: string
    items: ProgressDrilldownItem[] | null
    count: number
    hasMore: boolean
    error: string | null
  } | null>(null)
  const key = target ? `${target.dimension}:${target.bucket}` : null
  if (target && key && state?.key !== key) {
    setState({ key, items: null, count: 0, hasMore: false, error: null })
    void projectOverviewClient
      .drilldown(projectId, target.dimension, target.bucket)
      .then((result) =>
        setState({
          key,
          items: result.data?.items ?? null,
          count: result.data?.count ?? 0,
          hasMore: result.data?.hasMore ?? false,
          error: result.error?.message ?? null,
        })
      )
  }
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          setState(null)
          onClose()
        }
      }}
    >
      <DialogContent className="motion-reduce:animate-none motion-reduce:duration-0 sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{target?.title ?? 'Records'}</DialogTitle>
          <DialogDescription>The records behind this count.</DialogDescription>
        </DialogHeader>
        {state?.error ? (
          <p role="alert" className="text-bad text-small">
            {state.error}
          </p>
        ) : state?.items === null || !state ? (
          <p className="text-fg-muted text-small" role="status">
            Loading records
          </p>
        ) : state.items.length === 0 ? (
          <p className="text-fg-muted text-small">No records.</p>
        ) : (
          <>
            <ul className="divide-line max-h-80 divide-y overflow-y-auto">
              {state.items.map((item) => {
                const href = itemHref(item)
                return (
                  <li
                    key={`${item.kind}:${item.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 py-1.5"
                  >
                    {href ? (
                      <Link
                        href={href}
                        className="text-info text-small underline"
                      >
                        {item.label}
                      </Link>
                    ) : (
                      <span className="text-small">{item.label}</span>
                    )}
                    <span className="text-fg-muted text-caption shrink-0">
                      {item.status}
                    </span>
                  </li>
                )
              })}
            </ul>
            {state.hasMore ? (
              <p className="text-fg-muted text-caption">
                Showing {state.items.length} of {state.count}.
              </p>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Count({
  label,
  value,
  onOpen,
}: {
  label: string
  value: number
  onOpen: () => void
}) {
  return (
    <Button
      variant="ghost"
      className="h-auto min-h-11 flex-col items-start gap-0 px-2 py-1 md:min-h-0"
      aria-label={`${value} ${label}, show records`}
      onClick={onOpen}
    >
      <span className="text-[18px] leading-6 font-medium tabular-nums">
        {value}
      </span>
      <span className="text-fg-muted text-caption">{label}</span>
    </Button>
  )
}

export function WorkGraph({ history }: { history: ProjectProgressHistory }) {
  const { points } = history
  const width = 240
  const height = 56
  const max = Math.max(
    1,
    ...points.flatMap((point) => [point.scope, point.completed])
  )
  const x = (index: number) =>
    points.length <= 1 ? 0 : (index / (points.length - 1)) * width
  const y = (value: number) => height - (value / max) * height
  const line = (pick: 'scope' | 'completed') =>
    points.map((point, i) => `${x(i)},${y(point[pick])}`).join(' ')
  return (
    <figure className="flex flex-col gap-1">
      {points.length > 1 ? (
        <div className="flex max-w-sm gap-2">
          <div className="text-fg-muted text-caption flex flex-col justify-between">
            <span>{max}</span>
            <span>0</span>
          </div>
          <svg
            role="img"
            aria-label="Work graph: scope and completed Issues over time"
            viewBox={`0 0 ${width} ${height}`}
            className="h-14 w-full max-w-sm"
          >
            <polyline
              points={line('scope')}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              className="text-fg-muted"
            />
            <polyline
              points={line('completed')}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="text-fg"
            />
          </svg>
        </div>
      ) : null}
      {points.length > 1 ? (
        <>
          <div className="text-fg-muted text-caption flex max-w-sm justify-between">
            <span>
              {new Date(points[0].date * 1000).toLocaleDateString('en', {
                timeZone: 'UTC',
              })}
            </span>
            <span>
              {new Date(
                points[points.length - 1].date * 1000
              ).toLocaleDateString('en', { timeZone: 'UTC' })}
            </span>
          </div>
          <figcaption className="text-fg-muted text-caption flex gap-4">
            <span>┄ Scope</span>
            <span>━ Completed</span>
          </figcaption>
        </>
      ) : (
        <figcaption className="text-fg-muted text-caption">
          Not enough history yet.
        </figcaption>
      )}
    </figure>
  )
}

export type OpenDrilldown = (
  dimension: ProgressDimension,
  bucket: string,
  title: string
) => void

/**
 * The work bar. There is deliberately no overall percentage and the bar is
 * labelled "Work progress", not Project completion.
 */
export function ProgressTile({
  progress,
  open,
}: {
  progress: ProjectProgress
  open: OpenDrilldown
}) {
  const { work } = progress
  return (
    <InsightTile title="Progress" state={{ kind: 'ready' }}>
      <InsightProgress
        completed={work.completed}
        total={work.total}
        segments={[
          {
            key: 'completed',
            label: 'Completed',
            value: work.completed,
            onSelect: () => open('work', 'completed', 'Completed Work'),
          },
          {
            key: 'started',
            label: 'In progress',
            value: work.started,
            onSelect: () => open('work', 'started', 'Work in progress'),
          },
          {
            key: 'notStarted',
            label: 'Not started',
            value: work.notStarted,
            onSelect: () => open('work', 'notStarted', 'Work not started'),
          },
        ]}
      />
      <button
        type="button"
        className="text-fg-muted text-caption underline"
        onClick={() => open('work', 'canceled', 'Canceled Work')}
      >
        Canceled {work.canceled}
      </button>
      <p className="text-fg-muted text-caption">
        Estimated:{' '}
        {work.estimate.ratio === null
          ? 'Nothing to measure'
          : `${formatRatio(work.estimate.ratio)} of points done`}
        {work.estimate.unestimated > 0
          ? ` · ${work.estimate.unestimated} ${work.estimate.unestimated === 1 ? 'Issue has' : 'Issues have'} no estimate`
          : ''}
      </p>
    </InsightTile>
  )
}

/** Runs, verification and docs as three compact tiles; an all-zero group is one line. */
export function DeliveryRow({
  progress,
  open,
}: {
  progress: ProjectProgress
  open: OpenDrilldown
}) {
  const { runs, verification, documentation } = progress
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <InsightTile title="Runs" size="compact" state={{ kind: 'ready' }}>
        {runs.active + runs.completed + runs.failed === 0 ? (
          <InsightZeroSummary>No runs yet</InsightZeroSummary>
        ) : (
          <div className="flex flex-wrap gap-1">
            <Count
              label="Active"
              value={runs.active}
              onOpen={() => open('runs', 'active', 'Active Runs')}
            />
            <Count
              label="Completed"
              value={runs.completed}
              onOpen={() => open('runs', 'completed', 'Completed Runs')}
            />
            <Count
              label="Failed"
              value={runs.failed}
              onOpen={() => open('runs', 'failed', 'Failed Runs')}
            />
          </div>
        )}
      </InsightTile>
      <InsightTile
        title="Verification"
        size="compact"
        state={{ kind: 'ready' }}
      >
        {verification.verified + verification.pending + verification.failed ===
        0 ? (
          <InsightZeroSummary>No verification yet</InsightZeroSummary>
        ) : (
          <div className="flex flex-wrap gap-1">
            <Count
              label="Verified"
              value={verification.verified}
              onOpen={() => open('verification', 'verified', 'Verified')}
            />
            <Count
              label="Pending"
              value={verification.pending}
              onOpen={() =>
                open('verification', 'pending', 'Pending verification')
              }
            />
            <Count
              label="Failed"
              value={verification.failed}
              onOpen={() =>
                open('verification', 'failed', 'Failed verification')
              }
            />
          </div>
        )}
      </InsightTile>
      <InsightTile title="Docs" size="compact" state={{ kind: 'ready' }}>
        {documentation.current + documentation.pending === 0 ? (
          <InsightZeroSummary>No docs tracked</InsightZeroSummary>
        ) : (
          <div className="flex flex-wrap gap-1">
            <Count
              label="Current"
              value={documentation.current}
              onOpen={() => open('documentation', 'current', 'Current Docs')}
            />
            <Count
              label="Pending"
              value={documentation.pending}
              onOpen={() => open('documentation', 'pending', 'Docs pending')}
            />
          </div>
        )}
      </InsightTile>
    </div>
  )
}

/** Scope and completed Issues over the last 30 days. */
export function ScopeChartTile({
  history,
}: {
  history: ProjectProgressHistory
}) {
  return (
    <InsightTile
      title="Scope and completed, last 30 days"
      size="wide"
      state={{ kind: 'ready' }}
    >
      <WorkGraph history={history} />
    </InsightTile>
  )
}

/** Holds which drill-down is open; render `dialog` once beside the sections that call `open`. */
export function useDrilldown(projectId: string) {
  const [target, setTarget] = useState<Open | null>(null)
  const open: OpenDrilldown = (dimension, bucket, title) =>
    setTarget({ dimension, bucket, title })
  const dialog = (
    <DrilldownDialog
      projectId={projectId}
      target={target}
      onClose={() => setTarget(null)}
    />
  )
  return { open, dialog }
}
