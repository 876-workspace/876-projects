'use client'

import type {
  ProgressDimension,
  ProgressDrilldownItem,
  ProjectProgress,
  ProjectProgressHistory,
} from '@876/projects/project-progress'
import Link from 'next/link'
import { useState } from 'react'

import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { ProjectsButton } from '@/design-system/primitives/projects-button'

import { formatRatio, summarizeWorkGraph } from './overview-model.js'
import { projectOverviewClient } from './project-client.js'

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
    <ProjectsDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          setState(null)
          onClose()
        }
      }}
    >
      <ProjectsDialogContent className="motion-reduce:animate-none motion-reduce:duration-0 sm:max-w-[560px]">
        <ProjectsDialogHeader>
          <ProjectsDialogTitle>
            {target?.title ?? 'Records'}
          </ProjectsDialogTitle>
          <ProjectsDialogDescription>
            The records behind this count.
          </ProjectsDialogDescription>
        </ProjectsDialogHeader>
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
      </ProjectsDialogContent>
    </ProjectsDialog>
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
    <ProjectsButton
      variant="ghost"
      className="h-auto min-h-11 flex-col items-start gap-0 px-2 py-1 md:min-h-0"
      aria-label={`${value} ${label}, show records`}
      onClick={onOpen}
    >
      <span className="text-[18px] leading-6 font-medium tabular-nums">
        {value}
      </span>
      <span className="text-fg-muted text-caption">{label}</span>
    </ProjectsButton>
  )
}

export function WorkGraph({ history }: { history: ProjectProgressHistory }) {
  const { points } = history
  const width = 240
  const height = 56
  const max = Math.max(1, ...points.map((point) => point.scope))
  const x = (index: number) =>
    points.length <= 1 ? 0 : (index / (points.length - 1)) * width
  const y = (value: number) => height - (value / max) * height
  const line = (pick: 'scope' | 'completed') =>
    points.map((point, i) => `${x(i)},${y(point[pick])}`).join(' ')
  return (
    <figure className="flex flex-col gap-1">
      {points.length > 1 ? (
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
      ) : null}
      <figcaption className="text-fg-muted text-caption">
        {summarizeWorkGraph(history)} Dashed line is scope, solid line is
        completed.
      </figcaption>
    </figure>
  )
}

/**
 * Four separate summaries. There is deliberately no overall percentage and
 * the bar is labelled "Work progress", not Project completion.
 */
export function ProgressPanel({
  projectId,
  progress,
  history,
}: {
  projectId: string
  progress: ProjectProgress
  history: ProjectProgressHistory | null
}) {
  const [target, setTarget] = useState<Open | null>(null)
  const open = (dimension: ProgressDimension, bucket: string, title: string) =>
    setTarget({ dimension, bucket, title })
  const { work, runs, verification, documentation } = progress
  const ratio = work.countRatio
  return (
    <section aria-label="Progress" className="flex flex-col gap-4">
      <h2 className="text-fg text-small font-semibold">Progress</h2>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id="work-progress-label" className="text-small font-medium">
            Work progress
          </h3>
          <span className="text-fg-muted text-caption">
            {ratio === null
              ? 'Nothing to measure'
              : `${work.completed} of ${work.total} Issues (${formatRatio(ratio)})`}
          </span>
        </div>
        {ratio === null ? null : (
          <div
            role="progressbar"
            aria-labelledby="work-progress-label"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
            aria-valuetext={`${work.completed} of ${work.total} Issues completed`}
            className="bg-fg/[0.08] h-1.5 overflow-hidden rounded-full"
          >
            <div
              className="bg-good h-full rounded-full"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          <Count
            label="Completed"
            value={work.completed}
            onOpen={() => open('work', 'completed', 'Completed Work')}
          />
          <Count
            label="In progress"
            value={work.started}
            onOpen={() => open('work', 'started', 'Work in progress')}
          />
          <Count
            label="Not started"
            value={work.notStarted}
            onOpen={() => open('work', 'notStarted', 'Work not started')}
          />
          <Count
            label="Canceled"
            value={work.canceled}
            onOpen={() => open('work', 'canceled', 'Canceled Work')}
          />
        </div>
        <p className="text-fg-muted text-caption">
          Estimate:{' '}
          {work.estimate.ratio === null
            ? 'Nothing to measure'
            : `${formatRatio(work.estimate.ratio)} of estimated points done`}
          {work.estimate.unestimated > 0
            ? ` · ${work.estimate.unestimated} Issues unestimated`
            : ''}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <h3 className="text-small font-medium">Runs</h3>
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
        </div>
        <div>
          <h3 className="text-small font-medium">Verification</h3>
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
        </div>
        <div>
          <h3 className="text-small font-medium">Docs</h3>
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
        </div>
      </div>
      {history ? <WorkGraph history={history} /> : null}
      <DrilldownDialog
        projectId={projectId}
        target={target}
        onClose={() => setTarget(null)}
      />
    </section>
  )
}
