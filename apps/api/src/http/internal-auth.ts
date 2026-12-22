import { agentSessionActivity } from '../modules/agent-sessions/agent-session.activity.js'
import { createHash, timingSafeEqual } from 'node:crypto'

import type { NextFunction, Request, Response } from 'express'

import { attestVerifiedPerson } from './person-attestation.js'
import { sendProjectsError } from './result.js'
import {
  authorizeAnyProjectsScope,
  authorizeProjectsScope,
} from './scoped-auth.js'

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

/**
 * The route pattern a worker request is authorized against. Router-level
 * guards (`router.use('/:issueRef/comments', …)`) have no `req.route`, so the
 * pattern is rebuilt from the path by substituting matched params.
 */
export function workerRoutePattern(req: Request): string {
  const path = req.route
    ? req.baseUrl + String(req.route.path)
    : req.baseUrl + req.path
  const unused = new Map(
    Object.entries(req.params ?? {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
  const segments = path.split('/').map((segment) => {
    if (segment.startsWith(':')) return segment
    for (const [name, value] of unused) {
      if (segment === value || segment === encodeURIComponent(value)) {
        unused.delete(name)
        return `:${name}`
      }
    }
    return segment
  })
  return (
    segments
      .join('/')
      .replace(/^\/v1\/organizations\/[^/]+/, '')
      .replace(/^\/runs\/delivery(?=\/|$)/, '/delivery')
      .replace(/(.)\/$/, '$1') || '/'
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
      const route = workerRoutePattern(req)
      const permitted =
        typeof organizationId === 'string' &&
        (await authorizeWorkerRequest({
          organizationId,
          token: authorization.slice(7),
          method: req.method,
          route,
          params: req.params,
          query: req.query,
          body: req.body && typeof req.body === 'object' ? req.body : {},
          onAuthorized(executionId, claims) {
            res.locals.projectsAuth = { userId: null, role: 'worker' }
            res.locals.projectsDelegation = {
              executionId,
              tokenId: claims.tokenId,
              claims,
            }
            req.headers['x-issue-actor-type'] = 'agent'
            req.headers['x-issue-actor-id'] = executionId
            // Every authorized call counts as session activity below. Only a
            // successful write also corroborates the runtime projection.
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
          onDenied(claims) {
            const missingScope = route.startsWith('/issues/')
              ? req.method === 'GET'
                ? 'issue.read'
                : route.endsWith('/comments')
                  ? 'issue.comment.write'
                  : req.method === 'PATCH'
                    ? claims.scopeRole === 'orchestrator'
                      ? 'issue.transition'
                      : 'issue.transition.assigned'
                    : 'issue.create'
              : route.startsWith('/guidance/') && route.endsWith('/proposals')
                ? 'guidance.propose'
                : route.startsWith('/delivery/') && req.method === 'GET'
                  ? route.startsWith('/delivery/executions/') ||
                    route.startsWith('/delivery/agent-sessions/')
                    ? 'execution.self.read'
                    : 'run.read'
                  : route.startsWith('/delivery/executions/') &&
                      req.method === 'PATCH'
                    ? 'execution.self.write'
                    : route.startsWith('/delivery/executions/') &&
                        route.endsWith('/reports')
                      ? 'delivery.self.create'
                      : route.includes('delegation') ||
                          route.includes('/runtime-binding') ||
                          route.includes('/runtime-update')
                        ? 'execution.delegate'
                        : `permission for ${req.method} ${route}`
            res.locals.delegationDenial = {
              resource:
                req.params.issueRef ??
                req.params.executionId ??
                req.params.runId ??
                route,
              operation: `${req.method} ${route}`,
              missingScope,
              currentScope: {
                projectId: claims.projectId,
                runId: claims.runId,
                issueIds: claims.issueIds,
                readIssueIds: claims.readIssueIds ?? [],
                extraIssueGrants: claims.extraIssueGrants ?? [],
                capabilities: claims.capabilities,
                role: claims.scopeRole ?? 'worker',
              },
            }
          },
        }))
      if (!permitted) {
        if (res.locals.delegationDenial)
          return res.status(403).json({
            data: null,
            error: {
              code: 'projects/forbidden',
              message:
                'The delegated credential cannot perform this operation.',
              details: res.locals.delegationDenial,
              nextAction:
                'Create an access_request (projects_write resource access_request) with the associated issue and continue other work.',
            },
          })
        return sendProjectsError(res, 'projects/forbidden')
      }
      return agentSessionActivity(req, res, next)
    }
    const route = workerRoutePattern(req)
    const decision = await authorizeAnyProjectsScope(
      req,
      route.startsWith('/guidance-admin')
        ? [
            'projects.platform.manage',
            'guidance.read',
            'guidance.draft',
            'guidance.publish',
          ]
        : route.startsWith('/guidance/') &&
            (route.endsWith('/promote') ||
              route.endsWith('/applicability') ||
              route.endsWith('/proposals'))
          ? ['projects.platform.manage', 'guidance.draft']
          : route.startsWith('/guidance/') ||
              (route.startsWith('/repositories/') &&
                route.endsWith('/standards-checks'))
            ? ['projects.platform.manage', 'guidance.read']
            : ['projects.platform.manage']
    )
    if (!decision.ok)
      return sendProjectsError(
        res,
        decision.reason === 'forbidden'
          ? 'projects/forbidden'
          : 'projects/unauthorized',
        decision.reason === 'forbidden' &&
          route.startsWith('/guidance/') &&
          route.endsWith('/proposals')
          ? {
              message:
                'This credential cannot propose a guidance revision. It needs the guidance.draft scope (service credentials) or the guidance.propose capability (agent credentials). An owner grants guidance.draft to the service app in the organization settings, or issues the agent a credential with guidance.propose.',
            }
          : undefined
      )
    res.locals.projectsAuth = {
      userId: decision.principal.operator?.userId ?? null,
      role: 'service',
    }
    if (!(await attestVerifiedPerson(req, res))) return
    next()
  } catch (error) {
    next(error)
  }
}

export const requireInternal = requireInternalKey

/** Opt-in on bounded inspection routes; cron/admin GETs keep their existing guard. */
export async function requireOperatorReadOrInternal(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    if (req.method === 'GET') {
      const decision = await authorizeProjectsScope(
        req,
        'projects.platform.read'
      )
      if (decision.ok) {
        res.locals.projectsAuth = { userId: null, role: 'operator-read' }
        if (!(await attestVerifiedPerson(req, res))) return
        return next()
      }
    }
    return requireInternalKey(req, res, next)
  } catch (error) {
    next(error)
  }
}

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
