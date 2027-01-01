import { Router, type Request } from 'express'
import { prisma } from '../../db/index.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { memoizeRequest } from '../../platform/request-memo.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccessVia,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './agent-session.controller.js'
import { createLiveRecordRouter } from './live-record.routes.js'

async function projectIdForSessionParam(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const id = String(req.params.sessionId ?? '')
  // More than one guard can ask within a request. Asked of the Run, so that
  // the Project comes back in one statement.
  return memoizeRequest(`session-project:${tenant.id}:${id}`, async () => {
    const run = await prisma.run.findFirst({
      where: {
        tenantId: tenant.id,
        executions: { some: { tenantId: tenant.id, id } },
      },
      select: { projectId: true },
    })
    return run?.projectId ?? null
  })
}

async function projectIdForSessionStartBody(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const body = req.body as
    | {
        projectId?: unknown
        projectKey?: unknown
        issueKey?: unknown
        briefId?: unknown
        parent?: { sessionId?: unknown } | null
      }
    | undefined
  if (typeof body?.projectId === 'string' && body.projectId.trim()) {
    return body.projectId.trim()
  }
  if (typeof body?.projectKey === 'string' && body.projectKey.trim()) {
    const project = await projects.resolveProject(
      tenant.id,
      body.projectKey.trim()
    )
    return project?.id ?? null
  }
  if (typeof body?.issueKey === 'string' && body.issueKey.trim()) {
    const issue = await issues.resolveIssue(tenant.id, body.issueKey.trim())
    return issue?.projectId ?? null
  }
  if (typeof body?.briefId === 'string' && body.briefId.trim()) {
    const brief = await prisma.brief.findFirst({
      where: { tenantId: tenant.id, id: body.briefId.trim() },
      select: {
        run: { select: { projectId: true } },
        phase: { select: { projectId: true } },
      },
    })
    return brief?.run?.projectId ?? brief?.phase?.projectId ?? null
  }
  if (
    typeof body?.parent?.sessionId === 'string' &&
    body.parent.sessionId.trim()
  ) {
    const parent = await prisma.execution.findFirst({
      where: { tenantId: tenant.id, id: body.parent.sessionId.trim() },
      select: { run: { select: { projectId: true } } },
    })
    return parent?.run?.projectId ?? null
  }
  return null
}

export function createAgentSessionRouter(): Router {
  const router = Router({ mergeParams: true })
  const auth = [requireInternalKey, requireModules('delivery')]
  const orgScope = attachOrganizationProjectScope()
  const guardSessionRead = requireProjectAccessVia(
    projectIdForSessionParam,
    'read',
    { notFoundCode: 'agent-sessions/not-found' }
  )
  const guardSessionWrite = requireProjectAccessVia(
    projectIdForSessionParam,
    'write',
    { notFoundCode: 'agent-sessions/not-found' }
  )
  const guardStart = requireProjectAccessVia(
    projectIdForSessionStartBody,
    'write'
  )

  router.use(createLiveRecordRouter(auth))
  router.post(
    '/delivery/agent-sessions',
    [...auth, guardStart],
    controller.start
  )
  router.get('/delivery/agent-sessions', [...auth, orgScope], controller.list)
  router.post(
    '/delivery/issue-claims/claim-or-create',
    [...auth, guardStart],
    controller.claimOrCreateIssue
  )
  router.post(
    '/delivery/agent-sessions/:sessionId/path-check',
    [...auth, orgScope, guardSessionWrite],
    controller.checkPath
  )
  router.post(
    '/delivery/agent-sessions/:sessionId/claim-location',
    [...auth, orgScope, guardSessionWrite],
    controller.locateClaim
  )
  router.get(
    '/delivery/issue-claims/index',
    [...auth, orgScope],
    controller.listPathIndex
  )
  router.get(
    '/delivery/issue-claims',
    [...auth, orgScope],
    controller.listIssueClaims
  )
  router.get(
    '/delivery/agent-sessions/:sessionId',
    [...auth, guardSessionRead],
    controller.retrieve
  )
  router.post(
    '/delivery/agent-sessions/:sessionId/update',
    [...auth, guardSessionWrite],
    controller.update
  )
  router.post(
    '/delivery/agent-sessions/:sessionId/end',
    [...auth, guardSessionWrite],
    controller.end
  )
  return router
}
