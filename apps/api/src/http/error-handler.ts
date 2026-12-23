import { captureException, isEnabled } from '@sentry/cloudflare'
import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'

import { getLogger } from '../platform/logger.js'
import { getError } from './errors.js'
import {
  sendProjectsError,
  toClientError,
  zodErrorToProjectsError,
} from './result.js'

const log = getLogger('http')

/**
 * Terminal exception translation.
 *
 * Expected Projects failures are returned as values before reaching this middleware.
 * This boundary is reserved for validation-library exceptions and genuinely
 * unexpected faults.
 */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  void _next
  if (
    error instanceof SyntaxError &&
    (error as { type?: unknown }).type === 'entity.parse.failed'
  ) {
    return sendProjectsError(res, 'projects/invalid-request', {
      param: 'body',
      message: 'Invalid body: Request body must be valid JSON.',
      description: 'Request body must be valid JSON.',
    })
  }
  const limit = bodyLimit(error)
  if (limit !== null)
    return sendProjectsError(res, 'projects/request-too-large', {
      params: { limit: Math.floor(limit / 1024) },
    })
  if (error instanceof ZodError) {
    // Name the rejected field and log it: a bare "could not be processed"
    // hides whether a request body or a payload built by the server failed.
    const invalid = zodErrorToProjectsError(error, { rootParam: 'request' })
    log.warn(
      { issues: error.issues.slice(0, 10), path: _req.path },
      'zod_validation_failed'
    )
    return res.status(invalid.httpStatus).json({
      data: null,
      error: toClientError(invalid),
    })
  }

  if (isDatabaseBusy(error)) {
    res.setHeader('Retry-After', '5')
    log.warn({ path: _req.path }, 'database_busy')
    return sendProjectsError(res, 'projects/database-busy')
  }

  if (isEnabled()) captureException(error)
  log.error(
    {
      error_name: error instanceof Error ? error.name : typeof error,
      error_message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    },
    'unhandled_error'
  )
  const internal = getError('projects/internal-error')
  return res.status(internal.httpStatus).json({
    data: null,
    error: { code: internal.code, message: internal.message },
  })
}

export function notFoundHandler(_req: Request, res: Response) {
  const notFound = getError('projects/not-found')
  return res.status(notFound.httpStatus).json({
    data: null,
    error: { code: notFound.code, message: notFound.message },
  })
}

/** The limit in bytes that a request body passed, or null for any other error. */
function bodyLimit(error: unknown): number | null {
  const { type, limit } = (error ?? {}) as { type?: unknown; limit?: unknown }
  return type === 'entity.too.large' && typeof limit === 'number' ? limit : null
}

function isDatabaseBusy(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { code, message } = error as { code?: string; message?: string }
  return (
    code === 'P2024' ||
    (typeof message === 'string' &&
      /timed out while waiting for an open slot in the pool|timeout exceeded when trying to connect|unable to start a transaction in the given time/i.test(
        message
      ))
  )
}
