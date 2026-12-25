import type { Response } from 'express'
import type { ZodError, ZodType } from 'zod'

import {
  getError,
  type ErrorOptions,
  isProjectsError,
  type ProjectsError,
  type ProjectsErrorCode,
} from './errors.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type ListPayload<T> = {
  generatedAt?: number
  items: T[]
  hasMore: boolean
  totalCount?: number | null
  /** Sums over every row the request matches, not only this page. */
  totals?: unknown
  nextCursor?: string | null
}

const GENERIC_INVALID_REQUEST_MESSAGE = getError(
  'projects/invalid-request'
).message

function clientErrorMessage(error: ProjectsError): string {
  if (
    error.code === 'projects/invalid-request' &&
    error.message === GENERIC_INVALID_REQUEST_MESSAGE &&
    (error.param || error.description)
  ) {
    const detail = error.description ?? 'Invalid value.'
    return error.param ? `Invalid ${error.param}: ${detail}` : detail
  }
  return error.message
}

export type ParseInputOptions = {
  rootParam?: string
}

type ZodIssue = ZodError['issues'][number]

function zodIssuePath(issue: ZodIssue, rootParam: string): string {
  const segments = issue.path.map(String)
  if (
    issue.code === 'unrecognized_keys' &&
    'keys' in issue &&
    Array.isArray(issue.keys) &&
    issue.keys.length > 0
  ) {
    segments.push(String(issue.keys[0]))
  }
  return segments.length > 0 ? segments.join('.') : rootParam
}

function zodUnionSummary(issue: ZodIssue): string | null {
  if (
    issue.code !== 'invalid_union' ||
    !('errors' in issue) ||
    !Array.isArray(issue.errors)
  )
    return null
  const branches: string[] = []
  for (const branch of issue.errors) {
    if (!Array.isArray(branch) || branch.length === 0) continue
    const first = branch[0] as ZodIssue
    const branchPath = first.path.map(String).join('.')
    const text = branchPath ? `${branchPath}: ${first.message}` : first.message
    if (!branches.includes(text)) branches.push(text)
  }
  return branches.length > 0 ? branches.join(' or ') : null
}

function cleanZodReason(issue: ZodIssue, param: string): string {
  const raw =
    (issue.message === 'Invalid input' ? zodUnionSummary(issue) : null) ??
    issue.message
  const leaf = param.split('.').at(-1) ?? param
  if (leaf && raw.startsWith(`${leaf}: `)) {
    return raw.slice(leaf.length + 2)
  }
  return raw
}

/** Converts a Zod validation failure into a field-attributed `projects/invalid-request` error. */
export function zodErrorToProjectsError(
  error: ZodError,
  options: ParseInputOptions = {}
): ProjectsError {
  const rootParam = options.rootParam ?? 'body'
  const issues = error.issues.map((issue) => {
    const param = zodIssuePath(issue, rootParam)
    const message = cleanZodReason(issue, param)
    return {
      param,
      code: issue.code,
      message,
    }
  })
  const first = issues[0] ?? {
    param: rootParam,
    code: 'custom',
    message: 'Request validation failed.',
  }
  const description =
    issues.length > 1
      ? issues.map((item) => `${item.param}: ${item.message}`).join('; ')
      : first.message
  return getError('projects/invalid-request', {
    param: first.param,
    message: `Invalid ${first.param}: ${first.message}`,
    description,
    details: { issues },
  })
}

/** Parses controller input with Zod and returns a field-attributed `ServiceResult` error instead of throwing `ZodError`. */
export function parseRequestInput<T>(
  schema: ZodType<T>,
  input: unknown,
  options: ParseInputOptions = {}
): ServiceResult<T> {
  const parsed = schema.safeParse(input)
  if (parsed.success) return { data: parsed.data, error: null }
  return {
    data: null,
    error: zodErrorToProjectsError(parsed.error, options),
  }
}

/**
 * Attaches a failing field (`param`) and descriptive message/description to a
 * registered `ProjectsError` without altering errors that already name a field.
 */
export function withErrorField(
  error: ProjectsError,
  param: string,
  detail?: string
): ProjectsError {
  const nextParam = error.param ?? param
  const nextDescription = error.description ?? detail
  const baseMessage = typeof error.message === 'string' ? error.message : ''
  const nextMessage =
    detail && !baseMessage.includes(nextParam)
      ? detail
      : error.code === 'projects/invalid-request' &&
          (!baseMessage || baseMessage === GENERIC_INVALID_REQUEST_MESSAGE)
        ? `Invalid ${nextParam}: ${nextDescription ?? 'Invalid value.'}`
        : baseMessage || detail || `Invalid value for ${nextParam}.`
  return {
    ...error,
    param: nextParam,
    message: nextMessage,
    ...(nextDescription ? { description: nextDescription } : {}),
  }
}

/** Attaches `organizationId` and a field-named message to tenant resolution failures. */
export function tenantFieldError(
  error: ProjectsError,
  organizationId: string
): ProjectsError {
  return withErrorField(
    error,
    'organizationId',
    error.code === 'projects/delivery-disabled'
      ? `Delivery module is disabled for organizationId "${organizationId}".`
      : `organizationId "${organizationId}" does not have a 876 Projects workspace.`
  )
}

export function toClientError(error: ProjectsError) {
  return {
    code: error.code,
    message: clientErrorMessage(error),
    ...(error.param ? { param: error.param } : {}),
    ...([
      'projects/native-task-sync-unsupported',
      'projects/task-sync-session-mismatch',
      'projects/native-task-source-missing',
      'projects/native-task-snapshot-invalid',
      'projects/task-structural-wrapper',
      'projects/stale-task-revision',
    ].includes(error.code)
      ? {
          retryable: false,
          blocking: false,
          nextAction:
            'Continue implementation without native Task sync; reconcile a corrected snapshot later.',
        }
      : {}),
    ...(error.code === 'projects/execution-terminal'
      ? { nextAction: 'Start a new Run/Execution to continue implementation.' }
      : {}),
    ...(error.description ? { description: error.description } : {}),
    ...(error.code === 'projects/completion-blocked'
      ? {
          nextAction:
            'Resubmit the run.complete workflow after resolving the blockers or selecting a truthful non-success result.',
        }
      : {}),
    ...(error.blockers ? { blockers: error.blockers } : {}),
    ...(error.details ? { details: error.details } : {}),
  }
}

/** Sends a registered application error without duplicating code/message/status. */
export function sendProjectsError(
  res: Response,
  code: ProjectsErrorCode,
  options?: ErrorOptions
) {
  const error = getError(code, options)
  return res.status(error.httpStatus).json({
    data: null,
    error: toClientError(error),
  })
}

/**
 * Sends a service result while keeping expected failures as values.
 * Unexpected exceptions are deliberately not caught here; Express middleware
 * remains the final safety boundary for those.
 */
export function sendProjectsResult<T>(
  res: Response,
  result: ServiceResult<T> | ProjectsError | T,
  successStatus = 200
) {
  if (
    result &&
    typeof result === 'object' &&
    'data' in result &&
    'error' in result
  ) {
    const serviceResult = result as ServiceResult<T>
    if (serviceResult.error !== null) {
      if (serviceResult.error.code === 'agent-sessions/transaction-timeout')
        res.setHeader('Retry-After', '5')
      return res.status(serviceResult.error.httpStatus).json({
        data: null,
        error: toClientError(serviceResult.error),
      })
    }
    return res.status(successStatus).json({
      data: serviceResult.data,
      error: null,
    })
  }

  if (isProjectsError(result)) {
    return res.status(result.httpStatus).json({
      data: null,
      error: toClientError(result),
    })
  }

  return res.status(successStatus).json({ data: result, error: null })
}

/**
 * Sends a collection service result as the platform list object.
 */
export function sendProjectsList<T>(
  res: Response,
  result:
    ServiceResult<ListPayload<T> | T[]> | ListPayload<T> | T[] | ProjectsError,
  url: string
) {
  if (
    result &&
    typeof result === 'object' &&
    'data' in result &&
    'error' in result
  ) {
    const serviceResult = result as ServiceResult<ListPayload<T> | T[]>
    if (serviceResult.error !== null) {
      return res.status(serviceResult.error.httpStatus).json({
        data: null,
        error: toClientError(serviceResult.error),
      })
    }
    const inner = serviceResult.data
    if (Array.isArray(inner)) {
      return res.json({
        data: {
          object: 'list',
          data: inner,
          has_more: false,
          total_count: inner.length,
          url,
        },
        error: null,
      })
    }
    return res.json({
      data: {
        object: 'list',
        data: inner.items,
        ...(inner.generatedAt !== undefined
          ? { generatedAt: inner.generatedAt }
          : {}),
        has_more: inner.hasMore,
        total_count: inner.totalCount ?? null,
        ...(inner.totals !== undefined ? { totals: inner.totals } : {}),
        ...(inner.nextCursor !== undefined
          ? { next_cursor: inner.nextCursor }
          : {}),
        url,
      },
      error: null,
    })
  }

  if (isProjectsError(result)) {
    return res.status(result.httpStatus).json({
      data: null,
      error: toClientError(result),
    })
  }

  if (Array.isArray(result)) {
    return res.json({
      data: {
        object: 'list',
        data: result,
        has_more: false,
        total_count: result.length,
        url,
      },
      error: null,
    })
  }

  const payload = result as ListPayload<T>
  return res.json({
    data: {
      object: 'list',
      data: payload.items,
      ...(payload.generatedAt !== undefined
        ? { generatedAt: payload.generatedAt }
        : {}),
      has_more: payload.hasMore,
      total_count: payload.totalCount ?? null,
      ...(payload.nextCursor !== undefined
        ? { next_cursor: payload.nextCursor }
        : {}),
      url,
    },
    error: null,
  })
}

// Aliases matching platform conventions
export const sendError = sendProjectsError
export const sendResult = sendProjectsResult
export const sendList = sendProjectsList
