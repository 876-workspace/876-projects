import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { Router } from 'express'
import { isProjectsError } from '../../http/errors.js'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { sendProjectsError } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import * as repository from './external-work-items.repository.js'
import {
  invalidateLinkedPullRequestChangeSetsForBranch,
  refreshLinkedPullRequestChangeSets,
} from './github-change-set.js'
import { pullRequestChangeSchema } from './github-change-set.schemas.js'
import * as delivery from '../delivery/index.js'
import {
  mergedPullRequestSchema,
  reconcileSignedMerge,
  SignedMergeRepositoryMismatchError,
} from '../development-links/index.js'
import * as docs from '../docs/index.js'
import * as tenants from '../tenants/index.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github/github-issues.js'

const log = getLogger('github-webhooks')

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
const pushEventSchema = z.object({
  installation: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  repository: z.object({
    id: z.number().int().positive().refine(Number.isSafeInteger),
  }),
  ref: z.string().regex(/^refs\/heads\/.{1,255}$/),
  deleted: z.boolean(),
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
type SignedMergeConnection = {
  tenantId: string
  repositoryId: string
  installationId: string
  githubRepositoryId: string
  fullName: string
}

/**
 * M18 automatic post-merge reconciliation. Runs without an active AI when
 * a signed merged-PR receipt is processed: link state first (existing
 * semantics preserved), then the canonical Docs post-merge workflow once
 * per explicitly linked Run, using change paths resolved from the live
 * GitHub PR file list rather than only agent-declared paths. Never accepts
 * or completes Runs; publication stays state-guarded inside the Docs
 * domain, so retries are safe. Any throw keeps the receipt retryable via
 * the webhook queue instead of silently succeeding.
 */
async function reconcileDocsForSignedMerge(
  connection: SignedMergeConnection,
  payload: unknown
) {
  const merge = await reconcileSignedMerge(
    connection.tenantId,
    connection.repositoryId,
    connection.fullName,
    payload
  )
  if (merge.runIds.length === 0) return false
  let generatedPending = false
  const provider = await createGitHubIssueProvider(connection)
  const files = await provider.listPullRequestFiles(
    merge.event.pull_request.number
  )
  const observedPaths = [
    ...new Set(
      files.flatMap((file) =>
        file.oldPath ? [file.path, file.oldPath] : [file.path]
      )
    ),
  ]
  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId)
    throw new Error('Signed merge tenant has no organization')
  const pullRequestUrl = `https://github.com/${connection.fullName}/pull/${merge.event.pull_request.number}`
  for (const runId of merge.runIds) {
    const run = await delivery.resolveRun(connection.tenantId, runId)
    if (run.error !== null) {
      log.warn({
        msg: 'Skipping post-merge Docs reconciliation for a missing Run',
        tenantId: connection.tenantId,
        runId,
        code: run.error.code,
      })
      continue
    }
    // Prefer the signed base revision; fall back to the Run's stored base.
    // With neither, skip the Run rather than fabricating evidence.
    const baseRevision =
      merge.event.pull_request.base?.sha ?? run.data.baseRevision ?? null
    if (!baseRevision) {
      log.warn({
        msg: 'Skipping post-merge Docs reconciliation without a base revision',
        tenantId: connection.tenantId,
        runId,
      })
      continue
    }
    const reconciled = await docs.reconcilePostMerge(
      organizationId,
      run.data.projectId,
      {
        runId: run.data.id,
        baseRevision,
        mergeRevision: merge.event.pull_request.merge_commit_sha,
        pullRequestUrl,
        repositoryId: connection.repositoryId,
        contracts: [],
      },
      {
        repositoryId: connection.repositoryId,
        changedPaths: observedPaths,
        defaultBranch:
          merge.event.pull_request.base?.ref ===
          provider.repository.defaultBranch,
      }
    )
    if (reconciled.error !== null) {
      if (reconciled.error.code === 'projects/run-not-found') {
        log.warn({
          msg: 'Skipping post-merge Docs reconciliation for a missing Run',
          tenantId: connection.tenantId,
          runId,
        })
        continue
      }
      throw new Error(
        `Post-merge Docs reconciliation failed: ${reconciled.error.code}`
      )
    }
    if (reconciled.data.pendingGeneratedSections.length > 0)
      generatedPending = true
  }
  return generatedPending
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
    if (
      eventKind !== 'issues' &&
      eventKind !== 'pull_request' &&
      eventKind !== 'push'
    )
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
    if (eventKind === 'push') {
      const parsed = pushEventSchema.safeParse(payload)
      if (!parsed.success)
        return sendProjectsError(res, 'projects/invalid-request')
      await repository.enqueueWebhook(
        deliveryId,
        String(parsed.data.installation.id),
        String(parsed.data.repository.id),
        parsed.data.ref.slice('refs/heads/'.length),
        parsed.data,
        'push-updated'
      )
      return res.sendStatus(202)
    }
    if (eventKind === 'pull_request') {
      const parsed = mergedPullRequestSchema.safeParse(payload)
      if (!parsed.success) {
        const changed = pullRequestChangeSchema.safeParse(payload)
        if (!changed.success) return res.sendStatus(204)
        await repository.enqueueWebhook(
          deliveryId,
          String(changed.data.installation.id),
          String(changed.data.repository.id),
          String(changed.data.pull_request.number),
          changed.data,
          'pull-request-updated'
        )
        return res.sendStatus(202)
      }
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
          if (event.eventKind === 'pull-request-updated') {
            for (const connection of await repository.webhookConnections(
              event.installationId,
              event.githubRepositoryId
            ))
              await refreshLinkedPullRequestChangeSets(
                connection,
                event.payload
              )
            await repository.completeWebhook(event.deliveryId)
            processed++
            continue
          }
          if (event.eventKind === 'push-updated') {
            const parsed = pushEventSchema.safeParse(event.payload)
            if (!parsed.success) {
              await repository.completeWebhook(event.deliveryId)
              processed++
              continue
            }
            const branch = parsed.data.ref.slice('refs/heads/'.length)
            for (const connection of await repository.webhookConnections(
              event.installationId,
              event.githubRepositoryId
            ))
              await invalidateLinkedPullRequestChangeSetsForBranch(
                connection,
                branch
              )
            await repository.completeWebhook(event.deliveryId)
            processed++
            continue
          }
          if (event.eventKind === 'pull-request-merged') {
            let generatedPending = false
            // A signed merge is terminal evidence. It changes link state
            // and reconciles Docs for explicitly linked Runs, never
            // acceptance or Run completion.
            for (const connection of await repository.webhookConnections(
              event.installationId,
              event.githubRepositoryId
            )) {
              // A stale fullName (repository rename) or a foreign tenant
              // connection must not block the connections that do own this
              // PR: mismatch skips one connection, every other throw keeps
              // the receipt retryable.
              try {
                const pending = await reconcileDocsForSignedMerge(
                  connection,
                  event.payload
                )
                generatedPending = pending || generatedPending
              } catch (error) {
                if (!(error instanceof SignedMergeRepositoryMismatchError))
                  throw error
                log.warn({
                  msg: 'Skipping signed merge for a mismatched repository connection',
                  tenantId: connection.tenantId,
                  repositoryId: connection.repositoryId,
                })
              }
            }
            if (generatedPending) {
              await repository.retryWebhook(
                event.deliveryId,
                event.attempts + 1
              )
              continue
            }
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
