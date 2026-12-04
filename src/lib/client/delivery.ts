'use client'

import type {
  ExecutionTimelineContract,
  AgentTraceEventsResponse,
  AgentTranscriptSearchResponse,
  DeliveryModuleState,
  Run,
  RunTask,
  Execution,
  Decision,
  CompleteRunInput,
  AiObservationResolutionInput,
  AiModelObservation,
  AccountKeepAliveResult,
  KeepAliveSettings,
  DocsApplyPatchResult,
} from '@876/projects/contracts'

import { request } from './request.js'

export const deliveryClient = {
  readAccountKeepAlive(accountRef: string) {
    return request<{ keepAlive: KeepAliveSettings }>(
      `/api/delivery/accounts/${encodeURIComponent(accountRef)}/keep-alive`
    )
  },
  updateAccountKeepAlive(accountRef: string, setting: KeepAliveSettings) {
    return request<AccountKeepAliveResult>(
      `/api/delivery/accounts/${encodeURIComponent(accountRef)}/keep-alive`,
      { method: 'PUT', body: JSON.stringify(setting) }
    )
  },
  reviewDecision(
    decisionId: string,
    input: { status: 'accepted' | 'rejected'; note?: string }
  ) {
    return request<Decision>(
      `/api/delivery/decisions/${encodeURIComponent(decisionId)}/review`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  promoteReport(reportId: string) {
    return request<DocsApplyPatchResult>(
      `/api/execution-reports/${encodeURIComponent(reportId)}/promote`,
      { method: 'POST' }
    )
  },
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
  runtimeTimeline(executionId: string, cursor?: string) {
    return request<ExecutionTimelineContract>(
      `/api/delivery/executions/${encodeURIComponent(executionId)}/timeline${cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`}`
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
  listTasks(runId: string, signal?: AbortSignal) {
    return request<RunTask[]>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/tasks`,
      { signal }
    )
  },
  listExecutions(runId: string, signal?: AbortSignal) {
    return request<Execution[]>(
      `/api/delivery/runs/${encodeURIComponent(runId)}/executions`,
      { signal }
    )
  },
  setEnabled(isEnabled: boolean) {
    return request<DeliveryModuleState>('/api/delivery/module-state', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isEnabled }),
    })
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
