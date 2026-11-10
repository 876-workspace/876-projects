import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  createCorrectionResultSchema,
  type EscapedDefectRecordInput,
  executionReviewSchema,
  executionReviewSubmitResultSchema,
  reportWorkClassificationSchema,
  reviewFindingSchema,
  findingPatternsSchema,
  machineScanResultSchema,
  modelQualitySchema,
  unreviewedSchema,
  type FindingPatterns,
  type MachineScanResult,
  type FindingPatternsQuery,
  type ModelQuality,
  type ModelQualityQuery,
  type UnreviewedExecutions,
  type UnreviewedQuery,
  type CreateCorrectionInput,
  type CreateCorrectionResult,
  type ExecutionReview,
  type ExecutionReviewSubmitInput,
  type ExecutionReviewSubmitResult,
  type ReportWorkClassification,
  type ReviewFinding,
  type UpdateFindingInput,
} from '../types/reviews.js'

export interface ReviewActorOptions extends RequestOptions {
  actorUserId?: string
  actorExecutionId?: string
}

function actorHeaders(
  options: ReviewActorOptions
): Record<string, string> | undefined {
  const headers: Record<string, string> = {}
  if (options.actorUserId) headers['x-actor-user-id'] = options.actorUserId
  if (options.actorExecutionId) {
    headers['x-actor-execution-id'] = options.actorExecutionId
  }
  return Object.keys(headers).length > 0 ? headers : undefined
}

export function createReviewsResource(runtime: Runtime) {
  const root = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/reviews`
  const findingsRoot = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/review-findings`
  const correctionsRoot = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/corrections`
  const reportsRoot = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/reports`

  const definedQuery = (query: Record<string, string | number | undefined>) =>
    Object.fromEntries(
      Object.entries(query).filter(([, value]) => value !== undefined)
    ) as Record<string, string | number>

  const escapedRoot = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/escaped-defects`

  return {
    escaped: {
      record(
        org: string,
        input: EscapedDefectRecordInput,
        options: ReviewActorOptions = {}
      ) {
        return request<ExecutionReviewSubmitResult>(
          runtime,
          {
            method: 'POST',
            path: escapedRoot(org),
            body: input,
            headers: actorHeaders(options),
            signal: options.signal,
          },
          executionReviewSubmitResultSchema
        )
      },
    },
    quality(
      org: string,
      query: ModelQualityQuery = {},
      options: RequestOptions = {}
    ) {
      return request<ModelQuality>(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/quality`,
          query: definedQuery(query),
          signal: options.signal,
        },
        modelQualitySchema
      )
    },
    patterns(
      org: string,
      query: FindingPatternsQuery = {},
      options: RequestOptions = {}
    ) {
      return request<FindingPatterns>(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/patterns`,
          query: definedQuery(query),
          signal: options.signal,
        },
        findingPatternsSchema
      )
    },
    unreviewed(
      org: string,
      query: UnreviewedQuery = {},
      options: RequestOptions = {}
    ) {
      return request<UnreviewedExecutions>(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/unreviewed`,
          query: definedQuery(query),
          signal: options.signal,
        },
        unreviewedSchema
      )
    },
    machineScan(
      org: string,
      executionId: string,
      options: RequestOptions = {}
    ) {
      return request<MachineScanResult>(
        runtime,
        {
          method: 'POST',
          path: `/v1/organizations/${encodeURIComponent(org)}/executions/${encodeURIComponent(executionId)}/machine-scan`,
          signal: options.signal,
        },
        machineScanResultSchema
      )
    },
    submit(
      org: string,
      input: ExecutionReviewSubmitInput,
      options: ReviewActorOptions = {}
    ) {
      return request<ExecutionReviewSubmitResult>(
        runtime,
        {
          method: 'POST',
          path: root(org),
          body: input,
          headers: actorHeaders(options),
          signal: options.signal,
        },
        executionReviewSubmitResultSchema
      )
    },
    list(
      org: string,
      query: { execution?: string } = {},
      options: RequestOptions = {}
    ) {
      return request<ExecutionReview[]>(
        runtime,
        {
          method: 'GET',
          path: root(org),
          query: query.execution ? { execution: query.execution } : undefined,
          signal: options.signal,
        },
        z.array(executionReviewSchema)
      )
    },
    findings: {
      list(
        org: string,
        query: {
          execution?: string
          brief?: string
          run?: string
          correction?: string
          status?: string
          severity?: string
          category?: string
          model?: string
        } = {},
        options: RequestOptions = {}
      ) {
        return request<ReviewFinding[]>(
          runtime,
          {
            method: 'GET',
            path: findingsRoot(org),
            query: {
              ...(query.execution ? { execution: query.execution } : {}),
              ...(query.brief ? { brief: query.brief } : {}),
              ...(query.run ? { run: query.run } : {}),
              ...(query.correction ? { correction: query.correction } : {}),
              ...(query.status ? { status: query.status } : {}),
              ...(query.severity ? { severity: query.severity } : {}),
              ...(query.category ? { category: query.category } : {}),
              ...(query.model ? { model: query.model } : {}),
            },
            signal: options.signal,
          },
          z.array(reviewFindingSchema)
        )
      },
      retrieve(org: string, id: string, options: RequestOptions = {}) {
        return request<ReviewFinding>(
          runtime,
          {
            method: 'GET',
            path: `${findingsRoot(org)}/${encodeURIComponent(id)}`,
            signal: options.signal,
          },
          reviewFindingSchema
        )
      },
      update(
        org: string,
        id: string,
        input: UpdateFindingInput,
        options: ReviewActorOptions = {}
      ) {
        return request<ReviewFinding>(
          runtime,
          {
            method: 'PATCH',
            path: `${findingsRoot(org)}/${encodeURIComponent(id)}`,
            body: input,
            headers: actorHeaders(options),
            signal: options.signal,
          },
          reviewFindingSchema
        )
      },
    },
    corrections: {
      create(
        org: string,
        input: CreateCorrectionInput,
        options: ReviewActorOptions = {}
      ) {
        return request<CreateCorrectionResult>(
          runtime,
          {
            method: 'POST',
            path: correctionsRoot(org),
            body: input,
            headers: actorHeaders(options),
            signal: options.signal,
          },
          createCorrectionResultSchema
        )
      },
    },
    reports: {
      work(org: string, reportId: string, options: RequestOptions = {}) {
        return request<ReportWorkClassification>(
          runtime,
          {
            method: 'GET',
            path: `${reportsRoot(org)}/${encodeURIComponent(reportId)}/work`,
            signal: options.signal,
          },
          reportWorkClassificationSchema
        )
      },
    },
  }
}
