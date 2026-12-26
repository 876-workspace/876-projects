import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import {
  requireInternalKey,
  requireInternalKeyOrCron,
} from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  requireInternalKeyOrSession,
  getSessionUserId,
} from '../../http/session-auth.js'
import { guardIssue } from '../delivery/delivery.access.js'
import {
  attachOrganizationProjectScope,
  getRequestProjectAccessScope,
  requireProjectAccess,
} from '../software/project-access.js'
import {
  ingestGitHubEvent,
  isGitHubEvent,
  MAX_WEBHOOK_BYTES,
  verifyGitHubWebhook,
} from './code.ingress.js'
import { processPendingWebhooks } from './code.processor.js'
import * as delivery from './code.delivery.js'
import * as repository from './code.repository.js'
import * as providerActions from './code.provider-actions.js'
import * as service from './code.service.js'
import * as userLinks from './code.user-links.js'
import * as overview from './code.overview.js'

const orgParams = z.object({ organizationId: z.string().min(1) })

/** Signed GitHub ingress and the cron-driven receipt worker. Route and secret are unchanged. */
export function createGitHubWebhookRouter() {
  const router = Router()
  router.post('/webhooks/github', async (req: Request, res: Response) => {
    const secret = process.env.PROJECTS_GITHUB_WEBHOOK_SECRET
    if (!secret) return sendProjectsError(res, 'projects/github-not-configured')
    if (
      !Buffer.isBuffer(req.body) ||
      !verifyGitHubWebhook(
        req.body,
        req.header('x-hub-signature-256') ?? '',
        secret
      )
    )
      return sendProjectsError(res, 'projects/unauthorized')
    if (req.body.length > MAX_WEBHOOK_BYTES)
      return sendProjectsError(res, 'projects/github-webhook-too-large')
    const eventKind = req.header('x-github-event')
    // Unknown events are acknowledged so GitHub does not retry or disable the hook.
    if (!isGitHubEvent(eventKind)) return res.sendStatus(202)
    const deliveryId = req.header('x-github-delivery')
    if (!deliveryId || !/^[a-zA-Z0-9-]{1,100}$/.test(deliveryId))
      return sendProjectsError(res, 'projects/invalid-request')
    let payload: unknown
    try {
      payload = JSON.parse(req.body.toString('utf8'))
    } catch {
      return sendProjectsError(res, 'projects/invalid-request')
    }
    const outcome = await ingestGitHubEvent(eventKind, deliveryId, payload)
    if (outcome === 'invalid')
      return sendProjectsError(res, 'projects/invalid-request')
    return res.sendStatus(outcome === 'queued' ? 202 : 204)
  })
  router.get(
    '/internal/github/webhooks/process',
    requireInternalKeyOrCron,
    async (_req, res) =>
      res.json({
        data: { processed: await processPendingWebhooks() },
        error: null,
      })
  )
  router.get(
    '/internal/github/webhooks/retention',
    requireInternalKeyOrCron,
    async (_req, res) =>
      res.json({ data: await repository.purgeReceipts(), error: null })
  )
  return router
}

const issueParams = orgParams.extend({ issueRef: z.string().min(1) })
const reconcileParams = orgParams.extend({
  repositoryId: z.string().min(1),
  number: z.coerce.number().int().positive(),
})
const mergeBodySchema = z.strictObject({
  expectedHeadSha: z.string().regex(/^[a-f0-9]{40,64}$/),
  method: z.enum(['merge', 'squash', 'rebase']).optional(),
  // Trusted only from the internal key; a session principal always wins.
  actorUserId: z.string().min(1).optional(),
})
const linkParams = orgParams.extend({ id: z.string().min(1) })
const actor = (res: Response, supplied?: string) =>
  getSessionUserId(res) ?? supplied ?? 'system'

/** Org-scoped Code APIs. User links share the GitHub configuration guard. */
export function createCodeRouter() {
  const router = Router({ mergeParams: true })
  const read = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'issues.view',
  })
  const readDiffs = requireInternalKeyOrSession({
    module: 'git-diffs',
    permission: 'issues.view',
  })
  const write = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'issues.edit',
  })
  const admin = [requireInternalKey, requireModules('integrations')]
  router.get(
    '/issues/:issueRef/code/pull-requests',
    read,
    guardIssue,
    async (req: Request, res: Response) => {
      const p = issueParams.parse(req.params)
      return sendProjectsList(
        res,
        await delivery.listIssuePullRequestSummaries(
          p.organizationId,
          p.issueRef
        ),
        req.originalUrl
      )
    }
  )
  const edit = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.edit',
  })
  router.post(
    '/issues/:issueRef/code/branch',
    edit,
    guardIssue,
    async (req: Request, res: Response) => {
      const p = issueParams.parse(req.params)
      const body = z
        .strictObject({ repositoryId: z.string().min(1).optional() })
        .parse(req.body ?? {})
      return sendProjectsResult(
        res,
        await providerActions.createIssueBranch(
          p.organizationId,
          p.issueRef,
          actor(res),
          body.repositoryId
        ),
        201
      )
    }
  )
  router.post(
    '/issues/:issueRef/code/branch-copied',
    edit,
    guardIssue,
    async (req: Request, res: Response) => {
      const p = issueParams.parse(req.params)
      return sendProjectsResult(
        res,
        await providerActions.recordBranchCopied(
          p.organizationId,
          p.issueRef,
          actor(res)
        ),
        202
      )
    }
  )
  router.get(
    '/code/repositories',
    read,
    async (req: Request, res: Response) => {
      const p = orgParams.parse(req.params)
      return sendProjectsList(
        res,
        await service.listRepositories(p.organizationId),
        req.originalUrl
      )
    }
  )
  router.get(
    '/code/repositories/:repositoryId/pull-requests/:number',
    read,
    async (req: Request, res: Response) => {
      const p = reconcileParams.parse(req.params)
      return sendProjectsResult(
        res,
        await service.getStoredPullRequest(
          p.organizationId,
          p.repositoryId,
          p.number
        )
      )
    }
  )
  router.post(
    '/code/repositories/:repositoryId/pull-requests/:number/reconcile',
    write,
    async (req: Request, res: Response) => {
      const p = reconcileParams.parse(req.params)
      return sendProjectsResult(
        res,
        await service.reconcilePullRequest(
          p.organizationId,
          p.repositoryId,
          p.number
        )
      )
    }
  )
  router.get(
    '/code/repositories/:repositoryId/pull-requests/:number/files',
    readDiffs,
    async (req: Request, res: Response) => {
      const p = reconcileParams.parse(req.params)
      return sendProjectsResult(
        res,
        await delivery.listPullRequestFiles(
          p.organizationId,
          p.repositoryId,
          p.number
        )
      )
    }
  )
  router.post(
    '/code/repositories/:repositoryId/pull-requests/:number/merge',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    async (req: Request, res: Response) => {
      const p = reconcileParams.parse(req.params)
      const { actorUserId, ...body } = mergeBodySchema.parse(req.body)
      return sendProjectsResult(
        res,
        await delivery.mergePullRequest(
          p.organizationId,
          p.repositoryId,
          p.number,
          { actorUserId: getSessionUserId(res) ?? actorUserId ?? null, ...body }
        )
      )
    }
  )
  router.get(
    '/code/github-user-links',
    admin,
    async (req: Request, res: Response) => {
      const p = orgParams.parse(req.params)
      return sendProjectsList(
        res,
        await userLinks.listUserLinks(p.organizationId),
        req.originalUrl
      )
    }
  )
  router.post(
    '/code/github-user-links',
    admin,
    async (req: Request, res: Response) => {
      const p = orgParams.parse(req.params)
      const body = userLinks.githubUserLinkInputSchema.parse(req.body)
      return sendProjectsResult(
        res,
        await userLinks.createUserLink(
          p.organizationId,
          body,
          actor(res, body.actorUserId)
        ),
        201
      )
    }
  )
  router.patch(
    '/code/github-user-links/:id',
    admin,
    async (req: Request, res: Response) => {
      const p = linkParams.parse(req.params)
      return sendProjectsResult(
        res,
        await userLinks.updateUserLink(
          p.organizationId,
          p.id,
          userLinks.githubUserLinkUpdateSchema.parse(req.body)
        )
      )
    }
  )
  router.delete(
    '/code/github-user-links/:id',
    admin,
    async (req: Request, res: Response) => {
      const p = linkParams.parse(req.params)
      return sendProjectsResult(
        res,
        await userLinks.deleteUserLink(p.organizationId, p.id)
      )
    }
  )
  const settingsRead = requireInternalKeyOrSession({
    module: 'integrations',
    permission: 'projects.view',
  })
  const settingsEdit = requireInternalKeyOrSession({
    module: 'integrations',
    permission: 'projects.edit',
  })

  const automationRead = requireInternalKeyOrSession({
    module: 'automation',
    permission: 'projects.view',
  })
  const automationEdit = requireInternalKeyOrSession({
    module: 'automation',
    permission: 'projects.edit',
  })

  router.get(
    '/code/overview',
    settingsRead,
    attachOrganizationProjectScope(),
    async (req: Request, res: Response) => {
      const p = orgParams.parse(req.params)
      return sendProjectsResult(
        res,
        await overview.getGitHubOverview(
          p.organizationId,
          getRequestProjectAccessScope(res)
        )
      )
    }
  )

  router.post(
    '/code/repositories/:repositoryId/enabled',
    settingsEdit,
    async (req: Request, res: Response) => {
      const p = orgParams
        .extend({ repositoryId: z.string().min(1) })
        .parse(req.params)
      const body = z.strictObject({ enabled: z.boolean() }).parse(req.body)
      return sendProjectsResult(
        res,
        await overview.setRepositoryEnabled(
          p.organizationId,
          p.repositoryId,
          body.enabled
        )
      )
    }
  )

  router.get(
    '/code/automation/shadow-results',
    automationRead,
    attachOrganizationProjectScope(),
    async (req: Request, res: Response) => {
      const p = orgParams.parse(req.params)
      return sendProjectsResult(
        res,
        await overview.listShadowResults(
          p.organizationId,
          getRequestProjectAccessScope(res)
        )
      )
    }
  )

  router.post(
    '/code/automation/suggested-rules',
    automationEdit,
    async (req: Request, res: Response) => {
      const p = orgParams.parse(req.params)
      return sendProjectsResult(
        res,
        await overview.applySuggestedRules(
          p.organizationId,
          getSessionUserId(res)
        ),
        201
      )
    }
  )

  router.get(
    '/projects/:projectId/code/overview',
    read,
    requireProjectAccess('read'),
    async (req: Request, res: Response) => {
      const p = orgParams
        .extend({ projectId: z.string().min(1) })
        .parse(req.params)
      return sendProjectsResult(
        res,
        await overview.getProjectCodeOverview(p.organizationId, p.projectId)
      )
    }
  )

  const projectRead = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.view',
  })

  router.get(
    '/projects/:projectId/code/pull-requests/:pullRequestId',
    projectRead,
    requireProjectAccess('read'),
    async (req: Request, res: Response) => {
      const p = orgParams
        .extend({
          projectId: z.string().min(1),
          pullRequestId: z.string().min(1),
        })
        .parse(req.params)
      return sendProjectsResult(
        res,
        await service.getProjectPullRequest(
          p.organizationId,
          p.projectId,
          p.pullRequestId
        )
      )
    }
  )
  return router
}
