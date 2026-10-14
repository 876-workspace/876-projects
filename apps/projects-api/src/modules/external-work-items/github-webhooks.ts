import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { Router } from 'express'
import { isProjectsError } from '../../http/errors.js'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { sendProjectsError } from '../../http/result.js'
import * as repository from './external-work-items.repository.js'
import {
  mergedPullRequestSchema,
  reconcileSignedMerge,
} from '../development-links/index.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github-issues.js'

const eventSchema = z.object({
  installation: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  repository: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  issue: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
})
export function verifyGitHubWebhook(
  body: Buffer,
  signature: string,
  secret: string
) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature) || !secret) return false
  const expected = createHmac('sha256', secret).update(body).digest('hex')
  return timingSafeEqual(
    Buffer.from(signature.slice(7), 'hex'),
    Buffer.from(expected, 'hex')
  )
}
export function createGitHubWebhookRouter() {
  const router = Router()
  router.post('/webhooks/github', async (req, res) => {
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
    const eventKind = req.header('x-github-event')
    if (eventKind !== 'issues' && eventKind !== 'pull_request')
      return res.sendStatus(204)
    const deliveryId = req.header('x-github-delivery')
    if (!deliveryId || !/^[a-zA-Z0-9-]{1,100}$/.test(deliveryId))
      return sendProjectsError(res, 'projects/invalid-request')
    let payload: unknown
    try {
      payload = JSON.parse(req.body.toString('utf8'))
    } catch {
      return sendProjectsError(res, 'projects/invalid-request')
    }
    if (eventKind === 'pull_request') {
      const parsed = mergedPullRequestSchema.safeParse(payload)
      if (!parsed.success) return res.sendStatus(204)
      await repository.enqueueWebhook(
        deliveryId,
        String(parsed.data.installation.id),
        String(parsed.data.repository.id),
        String(parsed.data.pull_request.number),
        parsed.data
      )
      return res.sendStatus(202)
    }
    const parsed = eventSchema.safeParse(payload)
    if (!parsed.success)
      return sendProjectsError(res, 'projects/invalid-request')
    await repository.enqueueWebhook(
      deliveryId,
      String(parsed.data.installation.id),
      String(parsed.data.repository.id),
      String(parsed.data.issue.id)
    )
    return res.sendStatus(202)
  })
  router.get(
    '/internal/github/webhooks/process',
    requireInternalKeyOrCron,
    async (_req, res) => {
      const events = await repository.pendingWebhooks()
      let processed = 0
      for (const event of events) {
        if (!(await repository.claimWebhook(event.deliveryId))) continue
        // Fetch current remote state; payload arrival order never owns truth.
        try {
          if (event.eventKind === 'pull-request-merged') {
            // A signed merge is terminal evidence. It changes link state, never acceptance or Run completion.
            for (const connection of await repository.webhookConnections(
              event.installationId,
              event.githubRepositoryId
            ))
              await reconcileSignedMerge(
                connection.tenantId,
                connection.repositoryId,
                connection.fullName,
                event.payload
              )
            await repository.completeWebhook(event.deliveryId)
            processed++
            continue
          }
          const links = await repository.findWebhookLinks(
            event.installationId,
            event.githubRepositoryId,
            event.externalId
          )
          for (const link of links) {
            if (!link.repositoryId || link.externalNumber === null) continue
            const connection = await repository.getConnection(
              link.tenantId,
              link.repositoryId
            )
            if (!connection) continue
            const provider = await createGitHubIssueProvider(connection)
            const remote = await provider.getIssue(link.externalNumber)
            const snapshot = await repository.updateSnapshot(
              link.tenantId,
              link.workItemId,
              link.id,
              remote
            )
            if (isProjectsError(snapshot)) {
              if (snapshot.code === 'projects/external-work-item-not-found')
                continue
              if (snapshot.code === 'projects/github-publication-conflict') {
                await repository.markUnavailable(link.tenantId, link.id)
                continue
              }
              throw new Error(
                `Unexpected Projects snapshot error: ${snapshot.code}`
              )
            }
          }
          await repository.completeWebhook(event.deliveryId)
          processed++
        } catch (error) {
          await repository.retryWebhook(event.deliveryId, event.attempts + 1)
          if (!(error instanceof GitHubProviderError)) throw error
        }
      }
      return res.json({ data: { processed }, error: null })
    }
  )
  return router
}
