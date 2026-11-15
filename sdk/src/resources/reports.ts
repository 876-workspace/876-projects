import { credentialHeaders } from '../credential-headers.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { z } from 'zod'
import {
  aiDeliveryOverviewSchema,
  aiDeliveryResultReportSchema,
  aiDeliveryUsageReportSchema,
  aiOrchestrationReportSchema,
  aiDeliveryRetryReportSchema,
} from '../delivery-provenance-types.js'
import {
  budgetVarianceReportSchema,
  deliveryReportSchema,
  healthReportSchema,
  timeReportSchema,
  workloadReportSchema,
  workReportSchema,
  type BudgetVarianceReport,
  type DeliveryReport,
  type GetBudgetVarianceReportQuery,
  type GetDeliveryReportQuery,
  type GetHealthReportQuery,
  type GetTimeReportQuery,
  type GetWorkloadReportQuery,
  type GetWorkReportQuery,
  type HealthReport,
  type RequestOptions,
  type Result,
  type TimeReport,
  type WorkloadReport,
  type WorkReport,
} from '../types.js'

type ReportRequestOptions = RequestOptions & { actorMembershipId?: string }

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}`
}

function formatSuffix(format: string | undefined): string {
  return format === 'csv' ? '&format=csv' : ''
}

function actorHeaders(actorMembershipId: string | undefined) {
  return actorMembershipId
    ? { 'x-actor-membership-id': actorMembershipId }
    : undefined
}

async function requestText(
  runtime: Runtime,
  path: string,
  signal?: AbortSignal,
  actorMembershipId?: string
): Promise<Result<string>> {
  const credential = await credentialHeaders(runtime)
  if (!credential || credential.error)
    return {
      data: null,
      error: {
        code: 'projects/not-configured',
        message: 'The Projects client is not configured.',
      },
    }
  const response = await runtime.fetch(`${runtime.baseUrl}${path}`, {
    method: 'GET',
    headers: {
      ...credential.data,
      ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      ...actorHeaders(actorMembershipId),
    },
    signal,
  })
  if (!response.ok) {
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string } | null
      }
      if (payload?.error?.code)
        return {
          data: null,
          error: {
            code: payload.error.code,
            message:
              payload.error.message ??
              'The Projects service returned an error.',
          },
        }
    } catch {
      // Fall through to the generic invalid-response error below.
    }
    return {
      data: null,
      error: {
        code: 'projects/invalid-response',
        message: 'The Projects service returned an invalid response.',
      },
    }
  }
  return { data: await response.text(), error: null }
}

export function createReportsResource(runtime: Runtime) {
  async function work(
    organizationId: string,
    query: GetWorkReportQuery & ReportRequestOptions & { format: 'csv' }
  ): Promise<Result<string>>
  async function work(
    organizationId: string,
    query: GetWorkReportQuery & ReportRequestOptions
  ): Promise<Result<WorkReport>>
  async function work(
    organizationId: string,
    query: GetWorkReportQuery & ReportRequestOptions
  ): Promise<Result<WorkReport | string>> {
    const { projectId, from, to, format, signal, actorMembershipId } = query
    const search = new URLSearchParams()
    if (projectId !== undefined) search.set('projectId', projectId)
    search.set('from', String(from))
    search.set('to', String(to))
    const path = `${root(organizationId)}/reports/work?${search.toString()}${formatSuffix(format)}`
    if (format === 'csv')
      return requestText(runtime, path, signal, actorMembershipId)
    return request(
      runtime,
      {
        method: 'GET',
        path,
        signal,
        ...(actorMembershipId
          ? { headers: actorHeaders(actorMembershipId) }
          : {}),
      },
      workReportSchema
    )
  }

  async function health(
    organizationId: string,
    query: GetHealthReportQuery & ReportRequestOptions & { format: 'csv' }
  ): Promise<Result<string>>
  async function health(
    organizationId: string,
    query?: GetHealthReportQuery & ReportRequestOptions
  ): Promise<Result<HealthReport>>
  async function health(
    organizationId: string,
    query: GetHealthReportQuery & ReportRequestOptions = {}
  ): Promise<Result<HealthReport | string>> {
    const { format, signal, actorMembershipId } = query
    const path = `${root(organizationId)}/reports/health${format === 'csv' ? '?format=csv' : ''}`
    if (format === 'csv')
      return requestText(runtime, path, signal, actorMembershipId)
    return request(
      runtime,
      {
        method: 'GET',
        path,
        signal,
        ...(actorMembershipId
          ? { headers: actorHeaders(actorMembershipId) }
          : {}),
      },
      healthReportSchema
    )
  }

  async function time(
    organizationId: string,
    query: GetTimeReportQuery & ReportRequestOptions & { format: 'csv' }
  ): Promise<Result<string>>
  async function time(
    organizationId: string,
    query: GetTimeReportQuery & ReportRequestOptions
  ): Promise<Result<TimeReport>>
  async function time(
    organizationId: string,
    query: GetTimeReportQuery & ReportRequestOptions
  ): Promise<Result<TimeReport | string>> {
    const { groupBy, from, to, projectId, format, signal, actorMembershipId } =
      query
    const search = new URLSearchParams()
    search.set('groupBy', groupBy)
    search.set('from', String(from))
    search.set('to', String(to))
    if (projectId !== undefined) search.set('projectId', projectId)
    const path = `${root(organizationId)}/reports/time?${search.toString()}${formatSuffix(format)}`
    if (format === 'csv')
      return requestText(runtime, path, signal, actorMembershipId)
    return request(
      runtime,
      {
        method: 'GET',
        path,
        signal,
        ...(actorMembershipId
          ? { headers: actorHeaders(actorMembershipId) }
          : {}),
      },
      timeReportSchema
    )
  }

  async function budgetVariance(
    organizationId: string,
    query: GetBudgetVarianceReportQuery &
      ReportRequestOptions & { format: 'csv' }
  ): Promise<Result<string>>
  async function budgetVariance(
    organizationId: string,
    query: GetBudgetVarianceReportQuery & ReportRequestOptions
  ): Promise<Result<BudgetVarianceReport>>
  async function budgetVariance(
    organizationId: string,
    query: GetBudgetVarianceReportQuery & ReportRequestOptions
  ): Promise<Result<BudgetVarianceReport | string>> {
    const { from, to, format, signal, actorMembershipId } = query
    const search = new URLSearchParams()
    search.set('from', String(from))
    search.set('to', String(to))
    const path = `${root(organizationId)}/reports/budget-variance?${search.toString()}${formatSuffix(format)}`
    if (format === 'csv')
      return requestText(runtime, path, signal, actorMembershipId)
    return request(
      runtime,
      {
        method: 'GET',
        path,
        signal,
        ...(actorMembershipId
          ? { headers: actorHeaders(actorMembershipId) }
          : {}),
      },
      budgetVarianceReportSchema
    )
  }

  async function workload(
    organizationId: string,
    query: GetWorkloadReportQuery & ReportRequestOptions & { format: 'csv' }
  ): Promise<Result<string>>
  async function workload(
    organizationId: string,
    query: GetWorkloadReportQuery & ReportRequestOptions
  ): Promise<Result<WorkloadReport>>
  async function workload(
    organizationId: string,
    query: GetWorkloadReportQuery & ReportRequestOptions
  ): Promise<Result<WorkloadReport | string>> {
    const { from, to, projectId, format, signal, actorMembershipId } = query
    const search = new URLSearchParams()
    search.set('from', String(from))
    search.set('to', String(to))
    if (projectId !== undefined) search.set('projectId', projectId)
    const path = `${root(organizationId)}/reports/workload?${search.toString()}${formatSuffix(format)}`
    if (format === 'csv')
      return requestText(runtime, path, signal, actorMembershipId)
    return request(
      runtime,
      {
        method: 'GET',
        path,
        signal,
        ...(actorMembershipId
          ? { headers: actorHeaders(actorMembershipId) }
          : {}),
      },
      workloadReportSchema
    )
  }

  async function delivery(
    organizationId: string,
    query: GetDeliveryReportQuery & ReportRequestOptions & { format: 'csv' }
  ): Promise<Result<string>>
  async function delivery(
    organizationId: string,
    query: GetDeliveryReportQuery & ReportRequestOptions
  ): Promise<Result<DeliveryReport>>
  async function delivery(
    organizationId: string,
    query: GetDeliveryReportQuery & ReportRequestOptions
  ): Promise<Result<DeliveryReport | string>> {
    const { from, to, projectId, unit, format, signal, actorMembershipId } =
      query
    const search = new URLSearchParams()
    search.set('from', String(from))
    search.set('to', String(to))
    if (projectId !== undefined) search.set('projectId', projectId)
    if (unit !== undefined) search.set('unit', unit)
    const path = `${root(organizationId)}/reports/delivery?${search.toString()}${formatSuffix(format)}`
    if (format === 'csv')
      return requestText(runtime, path, signal, actorMembershipId)
    return request(
      runtime,
      {
        method: 'GET',
        path,
        signal,
        ...(actorMembershipId
          ? { headers: actorHeaders(actorMembershipId) }
          : {}),
      },
      deliveryReportSchema
    )
  }

  function aiReport<T>(name: string, schema: z.ZodType<T>) {
    async function retrieve(
      orgId: string,
      query: GetWorkReportQuery & RequestOptions & { format: 'csv' }
    ): Promise<Result<string>>
    async function retrieve(
      orgId: string,
      query: GetWorkReportQuery & RequestOptions
    ): Promise<Result<T>>
    async function retrieve(
      orgId: string,
      query: GetWorkReportQuery & RequestOptions
    ): Promise<Result<T | string>> {
      const search = new URLSearchParams({
        from: String(query.from),
        to: String(query.to),
      })
      if (query.projectId) search.set('projectId', query.projectId)
      const path = `${root(orgId)}/reports/ai-delivery/${name}?${search}${formatSuffix(query.format)}`
      if (query.format === 'csv')
        return requestText(runtime, path, query.signal)
      return request(
        runtime,
        { method: 'GET', path, signal: query.signal },
        schema
      )
    }
    return retrieve
  }
  return {
    work,
    health,
    time,
    budgetVariance,
    workload,
    delivery,
    aiDelivery: {
      results: aiReport('results', aiDeliveryResultReportSchema),
      overview: aiReport('overview', aiDeliveryOverviewSchema),
      orchestration: aiReport('orchestration', aiOrchestrationReportSchema),
      retries: aiReport('retries', aiDeliveryRetryReportSchema),
      usage: {
        model: aiReport('usage/model', aiDeliveryUsageReportSchema),
        provider: aiReport('usage/provider', aiDeliveryUsageReportSchema),
        harness: aiReport('usage/harness', aiDeliveryUsageReportSchema),
        route: aiReport('usage/route', aiDeliveryUsageReportSchema),
      },
    },
  }
}
