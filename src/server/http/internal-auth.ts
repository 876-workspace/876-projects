import { agentSessionActivity } from '../modules/agent-sessions/agent-session.activity.js'
import { createHash, timingSafeEqual } from 'node:crypto'

import type { NextFunction, Request, Response } from 'express'

import { sendProjectsError } from './result.js'
import { authorizeProjectsScope } from './scoped-auth.js'

/**
 * Compares two secrets in constant time. Both sides are hashed first so the
 * comparison is length-independent — `timingSafeEqual` throws on differing
 * lengths, and that throw is itself an oracle for the configured key's length.
 */
export function secretsMatch(presented: string, configured: string): boolean {
  if (!presented || !configured) return false

  return timingSafeEqual(
    createHash('sha256').update(presented, 'utf8').digest(),
    createHash('sha256').update(configured, 'utf8').digest()
  )
}

export async function requireInternalKey(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const authorization = req.header('authorization') ?? ''
    if (authorization.startsWith('Bearer pjdt_')) {
      const { authorizeWorkerRequest, recordAuthenticatedExecutionActivity } =
        await import('../modules/delivery/index.js')
      const organizationId = req.params.organizationId
      const route = (req.baseUrl + String(req.route.path)).replace(
        /^\/v1\/organizations\/[^/]+/,
        ''
      )
      const permitted =
        typeof organizationId === 'string' &&
        (await authorizeWorkerRequest({
          organizationId,
          token: authorization.slice(7),
          method: req.method,
          route,
          params: req.params,
          body: req.body && typeof req.body === 'object' ? req.body : {},
          onAuthorized(executionId) {
            res.locals.projectsAuth = { userId: null, role: 'worker' }
            req.headers['x-issue-actor-type'] = 'agent'
            req.headers['x-issue-actor-id'] = executionId
            // Reads, presence traffic and failed writes advance no work clock.
            if (
              !['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ||
              route.startsWith('/guidance/') ||
              route.startsWith('/delivery/')
            )
              return
            res.once('finish', () => {
              if (res.statusCode < 400)
                void recordAuthenticatedExecutionActivity(
                  organizationId as string,
                  executionId
                )
            })
          },
        }))
      if (!permitted) return sendProjectsError(res, 'projects/forbidden')
      return agentSessionActivity(req, res, next)
    }
    const decision = await authorizeProjectsScope(
      req,
      'projects.platform.manage'
    )
    if (!decision.ok)
      return sendProjectsError(
        res,
        decision.reason === 'forbidden'
          ? 'projects/forbidden'
          : 'projects/unauthorized'
      )
    res.locals.projectsAuth = { userId: null, role: 'service' }
    next()
  } catch (error) {
    next(error)
  }
}

export const requireInternal = requireInternalKey

/**
 * Vercel Cron calls with `Authorization: Bearer $CRON_SECRET` and cannot set
 * custom headers, so scheduled internal routes accept that secret as well as
 * a scoped platform token. An unset secret never matches.
 */
export function requireInternalKeyOrCron(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const cronSecret = process.env.CRON_SECRET
  const authorization = req.header('authorization') ?? ''
  const bearer = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : ''
  if (cronSecret && bearer && secretsMatch(bearer, cronSecret)) return next()

  return requireInternalKey(req, res, next)
}
