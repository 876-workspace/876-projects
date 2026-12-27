import type { ErrorRequestHandler, RequestHandler } from 'express'

import { sendProjectsResult } from '../../http/result.js'

/**
 * `POST /issues/check` runs the create handler itself, so a check can never
 * ask less than a create does. `create` throws this where its writes would
 * start.
 */
export class IssueCheckPassed extends Error {}

/** Set on the server only: no request body or header reaches this flag. */
export const markIssueCheck: RequestHandler = (_req, res, next) => {
  res.locals.issueCheckOnly = true
  next()
}

export const answerIssueCheck: ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (!(error instanceof IssueCheckPassed)) return next(error)
  sendProjectsResult(res, {
    data: { object: 'issue.check' as const, valid: true },
    error: null,
  })
}
