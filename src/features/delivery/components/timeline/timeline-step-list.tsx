'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type {
  Decision,
  ExecutionTimelineContract,
} from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  Clock,
  Minus,
  TriangleAlertIcon,
  XCircle,
} from '@/components/ui/icons'
import { deliveryClient } from '@/lib/client/delivery'
import { ModelName } from '@/ai/catalog/model-name'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { Textarea } from '@/design-system/forms/textarea'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'
import {
  formatTimelineDuration,
  statusBadgeTone,
  type TimelineLane,
  type TimelineStepRow,
  type TimelineStepStatusKind,
} from './timeline-model.js'

export type StepListTab = 'steps' | 'reports' | 'decisions'

export type TimelineStepListProps = {
  selectedLane: TimelineLane | null
  rows: readonly TimelineStepRow[]
  openDecisions: readonly Decision[]
  allDecisions: readonly Decision[]
  canDecide: boolean
  /** Highlighted step row id (set when clicking a bar on the timeline). */
  activeRowId: string | null
  /** Controlled active tab when coordinated with the timeline workspace. */
  tab?: StepListTab
  onTabChange?: (tab: StepListTab) => void
  /** Controlled expanded row ids when coordinated with the timeline workspace. */
  expandedIds?: ReadonlySet<string>
  onToggleRow?: (rowId: string) => void
  /** Current execution id when rendered on Execution detail (suppresses redundant "Open execution" link). */
  currentExecutionId?: string | null
  /** Optional lazy-loaded runtime timeline cache callback for Run detail. */
  onRuntimeTimelineLoaded?: (
    executionId: string,
    timeline: ExecutionTimelineContract
  ) => void
  /** Whether runtime items are already included in `rows` for the selected lane. */
  hasRuntimeTimeline?: boolean
  className?: string
}

function StepStatusIcon({ kind }: { kind: TimelineStepStatusKind }) {
  switch (kind) {
    case 'passed':
      return (
        <CheckCircle
          aria-hidden="true"
          className="text-good size-4 shrink-0"
        />
      )
    case 'failed':
      return (
        <XCircle aria-hidden="true" className="text-bad size-4 shrink-0" />
      )
    case 'running':
      return <Clock aria-hidden="true" className="text-data size-4 shrink-0" />
    case 'waiting':
      return (
        <TriangleAlertIcon
          aria-hidden="true"
          className="text-warn size-4 shrink-0"
        />
      )
    default:
      return (
        <Minus aria-hidden="true" className="text-fg-muted size-4 shrink-0" />
      )
  }
}

function InlineDecisionRow({
  decision,
  canDecide,
}: {
  decision: Decision
  canDecide: boolean
}) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [showNote, setShowNote] = useState(false)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<'accepted' | 'rejected' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [localStatus, setLocalStatus] = useState<string | null>(null)

  const resolvedStatus =
    decision.status !== 'proposed'
      ? decision.status
      : (localStatus ?? decision.status)
  const canAct =
    canDecide && resolvedStatus === 'proposed' && decision.provenance !== 'git'
  const panelId = `timeline-decision-${decision.id}`

  async function submitDecision(status: 'accepted' | 'rejected') {
    setPending(status)
    setError(null)
    try {
      const result = await deliveryClient.reviewDecision(decision.id, {
        status,
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      if (result.error) {
        setError(result.error.message)
      } else {
        setLocalStatus(status)
        setShowNote(false)
        router.refresh()
      }
    } catch {
      setError('The decision could not be updated. Try again.')
    } finally {
      setPending(null)
    }
  }

  return (
    <li
      data-slot="timeline-decision-row"
      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <StepStatusIcon
          kind={
            resolvedStatus === 'accepted'
              ? 'passed'
              : resolvedStatus === 'rejected'
                ? 'failed'
                : 'waiting'
          }
        />
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((v) => !v)}
          className="text-body text-fg flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
        >
          <span className="min-w-0 truncate">
            {decision.displayId ? `${decision.displayId} · ` : ''}
            {decision.title}
          </span>
          {expanded ? (
            <ChevronDown
              aria-hidden="true"
              className="text-fg-faint size-3.5 shrink-0"
            />
          ) : (
            <ChevronRight
              aria-hidden="true"
              className="text-fg-faint size-3.5 shrink-0"
            />
          )}
        </button>

        {canAct ? (
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending !== null}
              onClick={() => void submitDecision('rejected')}
            >
              {pending === 'rejected' ? 'Rejecting…' : 'Reject'}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={pending !== null}
              onClick={() => void submitDecision('accepted')}
            >
              {pending === 'accepted' ? 'Accepting…' : 'Accept'}
            </Button>
          </div>
        ) : (
          <Badge variant="pill" tone={statusBadgeTone(resolvedStatus)}>
            <span className="capitalize">
              {resolvedStatus.replaceAll('-', ' ')}
            </span>
          </Badge>
        )}
      </div>

      {canAct && !showNote ? (
        <div className="pl-6">
          <button
            type="button"
            onClick={() => setShowNote(true)}
            className="text-caption text-fg-muted hover:text-fg underline-offset-4 hover:underline"
          >
            Add review note
          </button>
        </div>
      ) : null}

      {canAct && showNote ? (
        <div className="flex flex-col gap-1.5 pl-6">
          <label
            htmlFor={`note-${decision.id}`}
            className="text-caption text-fg-muted font-medium"
          >
            Review note (optional)
          </label>
          <Textarea
            id={`note-${decision.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            rows={2}
            disabled={pending !== null}
          />
        </div>
      ) : null}

      {error ? (
        <div className="pl-6">
          <Callout
            tone="negative"
            role="alert"
            label="Decision was not updated"
          >
            {error}
          </Callout>
        </div>
      ) : null}

      <div
        id={panelId}
        hidden={!expanded}
        className="bg-raised border-line rounded-control ml-6 border p-3"
      >
        <Markdown content={decision.bodyMarkdown} className="text-small" />
        {decision.provenance === 'git' ? (
          <p className="text-caption text-fg-muted mt-2">
            Owned by Git file{' '}
            <code className="font-mono">
              {decision.sourceRef ?? '.agents/adr/'}
            </code>
            .
          </p>
        ) : null}
      </div>
    </li>
  )
}

/**
 * Selected-lane step list modelled after f01.png lower-left pane.
 * Shows status icons, titles, durations and details, expandable output,
 * optional on-demand runtime item loading, and inline Decision Accept/Reject actions.
 */
export function TimelineStepList({
  selectedLane,
  rows,
  openDecisions,
  allDecisions,
  canDecide,
  activeRowId,
  tab: controlledTab,
  onTabChange,
  expandedIds: controlledExpandedIds,
  onToggleRow,
  currentExecutionId = null,
  onRuntimeTimelineLoaded,
  hasRuntimeTimeline = false,
  className,
}: TimelineStepListProps) {
  const [uncontrolledTab, setUncontrolledTab] = useState<StepListTab>('steps')
  const [uncontrolledExpandedIds, setUncontrolledExpandedIds] = useState<
    Set<string>
  >(() => (activeRowId ? new Set([activeRowId]) : new Set()))
  const [loadingTrace, setLoadingTrace] = useState(false)
  const [traceErrorState, setTraceErrorState] = useState<{
    laneId: string
    message: string
  } | null>(null)
  const traceError =
    selectedLane && traceErrorState?.laneId === selectedLane.id
      ? traceErrorState.message
      : null

  const tab = controlledTab ?? uncontrolledTab
  const setTab = onTabChange ?? setUncontrolledTab
  const expandedIds = controlledExpandedIds ?? uncontrolledExpandedIds

  const stepRows = useMemo(
    () => rows.filter((row) => row.sourceType !== 'report'),
    [rows]
  )
  const reportRows = useMemo(
    () => rows.filter((row) => row.sourceType === 'report'),
    [rows]
  )

  const toggleRow = (id: string) => {
    if (onToggleRow) {
      onToggleRow(id)
      return
    }
    setUncontrolledExpandedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function loadExecutionTrace() {
    if (!selectedLane || !onRuntimeTimelineLoaded || loadingTrace) return
    const laneId = selectedLane.id
    setLoadingTrace(true)
    setTraceErrorState(null)
    try {
      const result = await deliveryClient.runtimeTimeline(laneId)
      if (result.error)
        setTraceErrorState({ laneId, message: result.error.message })
      else onRuntimeTimelineLoaded(laneId, result.data)
    } catch {
      setTraceErrorState({
        laneId,
        message: 'Runtime trace could not be loaded.',
      })
    } finally {
      setLoadingTrace(false)
    }
  }

  const tabOptions = [
    { value: 'steps' as const, label: `Steps (${stepRows.length})` },
    { value: 'reports' as const, label: `Reports (${reportRows.length})` },
    {
      value: 'decisions' as const,
      label:
        openDecisions.length > 0
          ? `Decisions (${openDecisions.length} open)`
          : `Decisions (${allDecisions.length})`,
    },
  ]

  const visibleRows = tab === 'steps' ? stepRows : reportRows

  return (
    <Card data-slot="timeline-step-list" className={cn('min-w-0', className)}>
      <CardHeader className="gap-3 sm:flex sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle role="heading" aria-level={2}>
              {selectedLane ? selectedLane.name : 'Run steps'}
            </CardTitle>
            {selectedLane && selectedLane.id !== currentExecutionId ? (
              <Link
                href={`/runs/executions/${encodeURIComponent(selectedLane.id)}`}
                className="text-caption text-accent-fg font-medium underline-offset-4 hover:underline"
              >
                Open execution
              </Link>
            ) : null}
          </div>
          {selectedLane ? (
            <p className="text-caption text-fg-muted flex flex-wrap items-center gap-1.5 truncate">
              <HarnessMark
                iconKey={selectedLane.harnessIconKey}
                name={selectedLane.harnessName}
              />
              <ModelName
                modelKey={
                  selectedLane.execution.canonicalModelKey ??
                  selectedLane.execution.modelKey
                }
                rawModelIdentifier={selectedLane.execution.rawModelIdentifier}
                name={selectedLane.modelName}
                iconKey={selectedLane.modelIconKey}
                effort={selectedLane.reasoningEffort}
                size={14}
              />
            </p>
          ) : null}
        </div>

        <SegmentedControl
          ariaLabel="Step list view"
          value={tab}
          onValueChange={setTab}
          options={tabOptions}
          className="h-(--console-control-sm) self-start"
        />
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {selectedLane && !hasRuntimeTimeline && onRuntimeTimelineLoaded ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-caption text-fg-muted">
              Showing Steps, Tasks, and checks for this lane.
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={loadingTrace}
              onClick={() => void loadExecutionTrace()}
            >
              {loadingTrace ? 'Loading runtime trace…' : 'Load runtime trace'}
            </Button>
          </div>
        ) : null}

        {traceError ? (
          <Callout tone="negative" role="alert" label="Runtime trace error">
            {traceError}
          </Callout>
        ) : null}

        {tab === 'decisions' ? (
          allDecisions.length === 0 ? (
            <p className="text-small text-fg-muted py-2">
              No decisions recorded for this run.
            </p>
          ) : (
            <ul
              aria-label="Run decisions"
              className="divide-divider flex flex-col divide-y"
            >
              {allDecisions.map((decision) => (
                <InlineDecisionRow
                  key={decision.id}
                  decision={decision}
                  canDecide={canDecide}
                />
              ))}
            </ul>
          )
        ) : visibleRows.length === 0 &&
          !(tab === 'steps' && openDecisions.length > 0) ? (
          <p className="text-small text-fg-muted py-2">
            {tab === 'steps'
              ? 'No steps or tasks recorded for this lane.'
              : 'No reports recorded for this lane.'}
          </p>
        ) : (
          <ol
            aria-label={
              tab === 'steps' ? 'Selected lane steps' : 'Selected lane reports'
            }
            className="divide-divider flex flex-col divide-y"
          >
            {visibleRows.map((row) => {
              const isExpanded = expandedIds.has(row.id)
              const hasOutput = Boolean(
                row.markdownOutput ||
                  row.codeOutput ||
                  row.criteria.length > 0 ||
                  row.metaBadges.length > 0 ||
                  row.href
              )
              const panelId = `step-output-${row.id}`

              return (
                <li
                  key={row.id}
                  data-step-row-id={row.id}
                  data-active={activeRowId === row.id ? 'true' : undefined}
                  className={cn(
                    'py-2.5 first:pt-0 last:pb-0',
                    activeRowId === row.id &&
                      'bg-raised rounded-row -mx-2 px-2'
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5">
                      <StepStatusIcon kind={row.statusKind} />
                    </span>

                    {hasOutput ? (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={panelId}
                        onClick={() => toggleRow(row.id)}
                        className="group/row flex min-w-0 flex-1 items-start justify-between gap-3 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-body text-fg font-medium break-words group-hover/row:underline">
                            {row.title}
                          </span>
                          <span className="text-caption text-fg-muted">
                            {row.kindLabel}
                          </span>
                        </span>
                        <span className="text-caption text-fg-muted flex shrink-0 items-center gap-2 pt-0.5 tabular-nums">
                          {row.durationSeconds !== null ? (
                            <span>
                              {formatTimelineDuration(row.durationSeconds)}
                            </span>
                          ) : null}
                          {row.detail ? (
                            <span
                              className={cn(
                                'max-w-36 truncate',
                                row.statusKind === 'failed' && 'text-bad-fg'
                              )}
                            >
                              {row.detail}
                            </span>
                          ) : null}
                          {isExpanded ? (
                            <ChevronDown
                              aria-hidden="true"
                              className="text-fg-faint size-3.5 shrink-0"
                            />
                          ) : (
                            <ChevronRight
                              aria-hidden="true"
                              className="text-fg-faint size-3.5 shrink-0"
                            />
                          )}
                        </span>
                      </button>
                    ) : (
                      <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-body text-fg font-medium break-words">
                            {row.title}
                          </span>
                          <span className="text-caption text-fg-muted">
                            {row.kindLabel}
                          </span>
                        </span>
                        <span className="text-caption text-fg-muted flex shrink-0 items-center gap-2 pt-0.5 tabular-nums">
                          {row.durationSeconds !== null ? (
                            <span>
                              {formatTimelineDuration(row.durationSeconds)}
                            </span>
                          ) : null}
                          {row.detail ? (
                            <span
                              className={cn(
                                'max-w-36 truncate',
                                row.statusKind === 'failed' && 'text-bad-fg'
                              )}
                            >
                              {row.detail}
                            </span>
                          ) : null}
                        </span>
                      </div>
                    )}
                  </div>

                  {hasOutput ? (
                    <div
                      id={panelId}
                      hidden={!isExpanded}
                      className="mt-2.5 ml-6.5 flex flex-col gap-2.5"
                    >
                      {row.metaBadges.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 tabular-nums">
                          {row.metaBadges.map((badge) => (
                            <span
                              key={badge}
                              className="bg-filled text-fg-muted text-caption rounded-pill px-2 py-0.5"
                            >
                              {badge}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {row.codeOutput ? (
                        <pre className="bg-raised border-line text-fg-body text-caption rounded-control overflow-x-auto border p-3 font-mono whitespace-pre-wrap break-words">
                          <code>{row.codeOutput}</code>
                        </pre>
                      ) : null}

                      {row.markdownOutput ? (
                        <div className="text-small text-fg-body min-w-0">
                          <Markdown content={row.markdownOutput} />
                        </div>
                      ) : null}

                      {row.criteria.length > 0 ? (
                        <ul className="text-small text-fg-body list-disc space-y-1 pl-5">
                          {row.criteria.map((criterion) => (
                            <li key={criterion}>{criterion}</li>
                          ))}
                        </ul>
                      ) : null}

                      {row.href ? (
                        <div>
                          <Link
                            href={row.href}
                            className="text-small text-accent-fg font-medium underline-offset-4 hover:underline"
                          >
                            Open full report
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              )
            })}

            {/* Inline open Decisions at the bottom of the Steps list (f01.png approve/deny row) */}
            {tab === 'steps' && openDecisions.length > 0
              ? openDecisions.map((decision) => (
                  <InlineDecisionRow
                    key={decision.id}
                    decision={decision}
                    canDecide={canDecide}
                  />
                ))
              : null}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
