'use client'

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type {
  Brief,
  Decision,
  Execution,
  ExecutionReportSummary,
  ExecutionTimelineContract,
  Run,
  RunStep,
  RunTask,
  TaskRollupContract,
  UsageSummary,
  Verification,
} from '@876/projects/contracts'
import { AgentTimeline } from './agent-timeline.js'
import {
  buildAgentTimelineData,
  buildUsageBreakdown,
  type TimelineBar,
} from './timeline-model.js'
import {
  TimelineStepList,
  type StepListTab,
} from './timeline-step-list.js'
import { TimelineUsageCard } from './timeline-usage-card.js'

export type RunTimelineWorkspaceProps = {
  run: Run | null
  executions: readonly Execution[]
  steps: readonly RunStep[]
  tasks: readonly RunTask[]
  briefs?: readonly Brief[]
  decisions?: readonly Decision[]
  reports?: readonly ExecutionReportSummary[]
  checks?: readonly Verification[]
  taskRollups?: readonly TaskRollupContract[]
  initialRuntimeTimelines?: Readonly<Record<string, ExecutionTimelineContract>>
  usageSummary?: UsageSummary | null
  now: number
  /** Pre-selected execution lane (defaults to the first lane, orchestrator first). */
  initialExecutionId?: string | null
  /** Execution owning the current route on `/runs/executions/[executionId]`. */
  currentExecutionId?: string | null
  /** Whether the viewer has `issues.edit` to accept/reject proposed Decisions. */
  canDecide?: boolean
  /** Additional cards rendered under the step list in the left column. */
  leftColumnExtra?: ReactNode
  /** Additional cards rendered under the Usage card in the right column. */
  rightColumnExtra?: ReactNode
}

/**
 * Interactive Phase 4 workspace (f01.png structure on Console tokens):
 * - Top full-width: `AgentTimeline`
 * - Below: two-column grid on desktop (`lg`+), stacked on phone:
 *   - Left: `TimelineStepList` for the selected lane + `leftColumnExtra`
 *   - Right: `TimelineUsageCard` + `rightColumnExtra`
 */
export function RunTimelineWorkspace({
  run,
  executions,
  steps,
  tasks,
  briefs = [],
  decisions = [],
  reports = [],
  checks = [],
  taskRollups = [],
  initialRuntimeTimelines = {},
  usageSummary = null,
  now,
  initialExecutionId = null,
  currentExecutionId = null,
  canDecide = false,
  leftColumnExtra,
  rightColumnExtra,
}: RunTimelineWorkspaceProps) {
  const [runtimeTimelines, setRuntimeTimelines] = useState<
    Record<string, ExecutionTimelineContract>
  >(() => ({ ...initialRuntimeTimelines }))

  const data = useMemo(
    () =>
      buildAgentTimelineData({
        run,
        executions,
        steps,
        tasks,
        briefs,
        decisions,
        reports,
        checks,
        taskRollups,
        runtimeTimelinesByExecution: runtimeTimelines,
        usageSummary,
        now,
      }),
    [
      run,
      executions,
      steps,
      tasks,
      briefs,
      decisions,
      reports,
      checks,
      taskRollups,
      runtimeTimelines,
      usageSummary,
      now,
    ]
  )

  const defaultLaneId = useMemo(() => {
    if (
      initialExecutionId &&
      data.lanes.some((lane) => lane.id === initialExecutionId)
    ) {
      return initialExecutionId
    }
    return data.lanes[0]?.id ?? null
  }, [data.lanes, initialExecutionId])

  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(
    defaultLaneId
  )
  const [selectedBarId, setSelectedBarId] = useState<string | null>(null)
  const [activeRowId, setActiveRowId] = useState<string | null>(null)
  const [stepTab, setStepTab] = useState<StepListTab>('steps')
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(
    () => new Set()
  )

  const effectiveLaneId =
    selectedLaneId && data.lanes.some((lane) => lane.id === selectedLaneId)
      ? selectedLaneId
      : defaultLaneId

  const selectedLane = useMemo(
    () => data.lanes.find((lane) => lane.id === effectiveLaneId) ?? null,
    [data.lanes, effectiveLaneId]
  )

  const isRootLane =
    selectedLane !== null && data.lanes[0]?.id === selectedLane.id

  const visibleStepRows = useMemo(() => {
    if (!selectedLane) return data.unassignedRows
    const laneRows = data.stepRowsByLane[selectedLane.id] ?? []
    if (isRootLane && data.unassignedRows.length > 0) {
      return [...laneRows, ...data.unassignedRows]
    }
    return laneRows
  }, [data.stepRowsByLane, data.unassignedRows, isRootLane, selectedLane])

  const usage = useMemo(
    () =>
      buildUsageBreakdown({
        selectedLane,
        runtimeTimeline: selectedLane
          ? (runtimeTimelines[selectedLane.id] ?? null)
          : null,
        taskRollups,
        usageSummary,
      }),
    [selectedLane, runtimeTimelines, taskRollups, usageSummary]
  )

  const handleSelectLane = useCallback((laneId: string) => {
    setSelectedLaneId(laneId)
    setSelectedBarId(null)
    setActiveRowId(null)
  }, [])

  const handleSelectBar = useCallback((bar: TimelineBar) => {
    setSelectedLaneId(bar.laneId)
    setSelectedBarId(bar.id)
    setActiveRowId(bar.stepRowId)
    if (bar.stepRowId) {
      setStepTab('steps')
      setExpandedRowIds((current) => {
        if (current.has(bar.stepRowId!)) return current
        const next = new Set(current)
        next.add(bar.stepRowId!)
        return next
      })
    }
  }, [])

  const handleToggleRow = useCallback((rowId: string) => {
    setExpandedRowIds((current) => {
      const next = new Set(current)
      if (next.has(rowId)) next.delete(rowId)
      else next.add(rowId)
      return next
    })
  }, [])

  const handleRuntimeTimelineLoaded = useCallback(
    (executionId: string, timeline: ExecutionTimelineContract) => {
      setRuntimeTimelines((current) => ({
        ...current,
        [executionId]: timeline,
      }))
    },
    []
  )

  return (
    <div
      data-slot="run-timeline-workspace"
      className="flex min-w-0 flex-col gap-4"
    >
      <AgentTimeline
        data={data}
        selectedLaneId={effectiveLaneId}
        selectedBarId={selectedBarId}
        onSelectLane={handleSelectLane}
        onSelectBar={handleSelectBar}
        currentExecutionId={currentExecutionId}
      />

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <TimelineStepList
            selectedLane={selectedLane}
            rows={visibleStepRows}
            openDecisions={data.openDecisions}
            allDecisions={data.allDecisions}
            canDecide={canDecide}
            activeRowId={activeRowId}
            tab={stepTab}
            onTabChange={setStepTab}
            expandedIds={expandedRowIds}
            onToggleRow={handleToggleRow}
            currentExecutionId={currentExecutionId}
            hasRuntimeTimeline={Boolean(
              selectedLane && runtimeTimelines[selectedLane.id]
            )}
            onRuntimeTimelineLoaded={handleRuntimeTimelineLoaded}
          />
          {leftColumnExtra}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <TimelineUsageCard usage={usage} />
          {rightColumnExtra}
        </div>
      </div>
    </div>
  )
}
