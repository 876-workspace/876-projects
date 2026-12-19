import { projectsFetch } from '../request-timeout.js'
import { credentialHeaders } from '../credential-headers.js'
import {
  reportDefinitionListResponseSchema,
  reportResultSchema,
} from '../reports/result.js'
import { REPORT_MAX_LIMIT, type ReportRunQuery } from '../reports/query.js'
import {
  reportQueryToSearchParams,
  type ReportExportQuery,
} from '../reports/url.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions, Result } from '../types.js'

type ReportRequestOptions = RequestOptions & { actorMembershipId?: string }

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/reports`
}

function actorHeaders(actorMembershipId: string | undefined) {
  return actorMembershipId
    ? { 'x-actor-membership-id': actorMembershipId }
    : undefined
}

async function requestText(
  runtime: Runtime,
  path: string,
  options: ReportRequestOptions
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
  const response = await projectsFetch(runtime.fetch)(`${runtime.baseUrl}${path}`, {
    method: 'GET',
    headers: {
      ...credential.data,
      ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      ...actorHeaders(options.actorMembershipId),
    },
    signal: options.signal,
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
  function send<T>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    options: ReportRequestOptions,
    schema: Parameters<typeof request<T>>[2]
  ) {
    return request<T>(
      runtime,
      {
        method,
        path,
        ...(body === undefined ? {} : { body }),
        signal: options.signal,
        ...(options.actorMembershipId
          ? { headers: actorHeaders(options.actorMembershipId) }
          : {}),
      },
      schema
    )
  }

  function run(
    organizationId: string,
    query: ReportRunQuery,
    options: ReportRequestOptions = {}
  ) {
    return send(
      'POST',
      `${root(organizationId)}/run`,
      query,
      options,
      reportResultSchema
    )
  }

  return {
    run,
    /** Follows the cursor so the result holds every row the query matches. */
    async runAll(
      organizationId: string,
      query: Omit<ReportRunQuery, 'limit' | 'cursor'>,
      options: ReportRequestOptions = {}
    ) {
      const paged = { ...query, limit: REPORT_MAX_LIMIT }
      const first = await run(organizationId, paged, options)
      if (first.error !== null) return first
      const rows = [...first.data.rows]
      let cursor = first.data.nextCursor
      while (cursor !== null) {
        const next = await run(organizationId, { ...paged, cursor }, options)
        // A page that fails fails the whole read; a partial report is never shown.
        if (next.error !== null) return next
        rows.push(...next.data.rows)
        cursor = next.data.nextCursor
      }
      return {
        data: { ...first.data, rows, hasMore: false, nextCursor: null },
        error: null,
      }
    },
    definitions(organizationId: string, options: ReportRequestOptions = {}) {
      return send(
        'GET',
        `${root(organizationId)}/definitions`,
        undefined,
        options,
        reportDefinitionListResponseSchema
      )
    },
    /** The CSV of every row the query matches. */
    export(
      organizationId: string,
      query: ReportExportQuery,
      options: ReportRequestOptions = {}
    ) {
      return requestText(
        runtime,
        `${root(organizationId)}/export?${reportQueryToSearchParams(query)}`,
        options
      )
    },
  }
}
