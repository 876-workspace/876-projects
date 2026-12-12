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
  AiObservationLookupResult,
  AiCatalogDeprecationList,
  AiCatalogSyncStatus,
  AiCatalogSyncRunList,
  AiCatalogSyncTriggerResult,
  AiCatalogFamilyUpdateInput,
  AiCatalogFamilyUpdateResult,
  AiCatalogModelUpdateInput,
  AiCatalogModelUpdateResult,
  AiModel,
  AccountKeepAliveResult,
  KeepAliveSettings,
  DocsApplyPatchResult,
  RelaunchExecutionResult,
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
  /** Retry an ended worker on the machine it first used, maybe on another model. */
  relaunchExecution(
    executionId: string,
    input: { harness?: string; model?: string; effort?: string } = {}
  ) {
    return request<RelaunchExecutionResult>(
      `/api/delivery/executions/${encodeURIComponent(executionId)}/relaunch`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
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
  lookupObservation(id: string) {
    return request<AiObservationLookupResult>(
      `/api/ai-catalog/observations/${encodeURIComponent(id)}/lookup`,
      { method: 'POST' }
    )
  },
  catalogSyncStatus(signal?: AbortSignal) {
    return request<AiCatalogSyncStatus>('/api/ai-catalog/sync-status', {
      signal,
    })
  },
  catalogDeprecations(signal?: AbortSignal) {
    return request<AiCatalogDeprecationList>('/api/ai-catalog/deprecations', {
      signal,
    })
  },
  triggerPlatformCatalogSync() {
    return request<AiCatalogSyncTriggerResult>(
      '/api/platform/ai-catalog/sync',
      { method: 'POST' }
    )
  },
  updatePlatformCatalogFamily(key: string, body: AiCatalogFamilyUpdateInput) {
    return request<AiCatalogFamilyUpdateResult>(
      `/api/platform/ai-catalog/families/${encodeURIComponent(key)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
    )
  },
  getPlatformCatalogModel(key: string, signal?: AbortSignal) {
    return request<AiModel>(
      `/api/platform/ai-catalog/models/${encodeURIComponent(key)}`,
      { signal }
    )
  },
  updatePlatformCatalogModel(key: string, body: AiCatalogModelUpdateInput) {
    return request<AiCatalogModelUpdateResult>(
      `/api/platform/ai-catalog/models/${encodeURIComponent(key)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
    )
  },
  listPlatformSyncRuns(
    query: { source?: string; limit?: number } = {},
    signal?: AbortSignal
  ) {
    const search = new URLSearchParams()
    if (query.source) search.set('source', query.source)
    if (query.limit !== undefined) search.set('limit', String(query.limit))
    const suffix = search.size > 0 ? `?${search}` : ''
    return request<AiCatalogSyncRunList>(
      `/api/platform/ai-catalog/sync-runs${suffix}`,
      { signal }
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
