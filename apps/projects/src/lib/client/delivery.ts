'use client'

import type {
  ExecutionTimelineContract,
  AgentTraceEventsResponse,
  AgentTranscriptSearchResponse,
  DeliveryModuleState,
  Run,
  CompleteRunInput,
  AiObservationResolutionInput,
  AiModelObservation,
} from '@876/projects/contracts'

import type { ActiveDeliveryWorkList } from '@876/projects'
import type { ActiveDeliveryScopeList } from '@/types/active-delivery-stream'
import type { LiveRunTasks } from '@/types/live-run-tasks'
import { request } from './request'

export const deliveryClient = {
  resumeRun(runId: string) {
    return request<{ runId: string; issueId: string }>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/resume`,
      { method: 'POST' }
    )
  },
  retryIssueLifecycle(runId: string) {
    return request<{ issueId: string; status: string }>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/retry-issue`,
      { method: 'POST' }
    )
  },
  finalizeRun(
    runId: string,
    input: Omit<CompleteRunInput, 'finalizingExecutionId'>
  ) {
    return request<Run>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/finalize`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  runtimeTimeline(executionId: string, cursor: string) {
    return request<ExecutionTimelineContract>(
      `/api/delivery/executions/${encodeURIComponent(executionId)}/timeline?cursor=${encodeURIComponent(cursor)}`
    )
  },
  runTasks(runId: string, signal?: AbortSignal) {
    return request<LiveRunTasks>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/tasks`,
      { signal }
    )
  },
  reconcileObservation(id: string, body: AiObservationResolutionInput) {
    return request<AiModelObservation>(
      `/api/ai-catalog/observations/${encodeURIComponent(id)}/reconcile`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
    )
  },
  retrieveRun(runId: string, signal?: AbortSignal) {
    return request<Run>(`/api/delivery/runs/${encodeURIComponent(runId)}`, {
      signal,
    })
  },
  setEnabled(isEnabled: boolean) {
    return request<DeliveryModuleState>('/api/delivery/module-state', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isEnabled }),
    })
  },
  active(
    limit: number,
    signal?: AbortSignal,
    liveOnly = false,
    startingAfter?: string
  ) {
    const search = new URLSearchParams({ limit: String(limit) })
    if (liveOnly) search.set('liveOnly', 'true')
    if (startingAfter) search.set('starting_after', startingAfter)
    return request<ActiveDeliveryWorkList>(`/api/delivery/active?${search}`, {
      signal,
    })
  },
  activeScopes(limit = 25, signal?: AbortSignal) {
    return request<ActiveDeliveryScopeList>(
      `/api/delivery/active-scopes?limit=${limit}`,
      { signal }
    )
  },
  searchTranscript(
    runId: string,
    transcriptId: string,
    query: string,
    limit = 10,
    signal?: AbortSignal
  ) {
    const search = new URLSearchParams({ query, limit: String(limit) })
    return request<AgentTranscriptSearchResponse>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/transcripts/${encodeURIComponent(transcriptId)}/search?${search}`,
      { signal }
    )
  },
  traceEvents(
    runId: string,
    traceId: string,
    filters: {
      event?: string
      tool?: string
      agentId?: string
      failedOnly?: boolean
      from?: number
      to?: number
      limit?: number
    } = {},
    signal?: AbortSignal
  ) {
    const search = new URLSearchParams()
    if (filters.event) search.set('event', filters.event)
    if (filters.tool) search.set('tool', filters.tool)
    if (filters.agentId) search.set('agentId', filters.agentId)
    if (filters.failedOnly) search.set('failedOnly', '1')
    if (filters.from !== undefined) search.set('from', String(filters.from))
    if (filters.to !== undefined) search.set('to', String(filters.to))
    if (filters.limit !== undefined) search.set('limit', String(filters.limit))
    const suffix = search.size > 0 ? `?${search}` : ''
    return request<AgentTraceEventsResponse>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/traces/${encodeURIComponent(traceId)}/events${suffix}`,
      { signal }
    )
  },
}
