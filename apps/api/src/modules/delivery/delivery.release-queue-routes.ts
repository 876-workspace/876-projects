import { Router } from 'express'
import { z } from 'zod'
import {
  releaseQueueClaimSchema,
  releaseQueueEnqueueSchema,
  releaseQueueFinishSchema,
  releaseQueueLeaseSchema,
} from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  getSessionPrincipal,
  requireInternalKeyOrSession,
  requireSessionAccess,
} from '../../http/session-auth.js'
import { resolveProjectActor } from '../software/project-access.js'
import { resolveEnabledTenant } from './delivery.service.js'
import {
  changeReleaseQueue,
  releaseQueuesForBoard,
} from './delivery.release-queue.js'

const paramsSchema = z.object({
  organizationId: z.string().min(1),
  repositoryId: z.string().min(1).max(185),
})
const manage = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'releases.manage',
})

export function createReleaseQueueRouter() {
  const router = Router({ mergeParams: true })
  router.get(
    '/delivery/release-queues',
    requireSessionAccess({ module: 'delivery', permission: 'projects.view' }),
    async (req, res) => {
      const organizationId = String(req.params.organizationId)
      const tenant = await resolveEnabledTenant(organizationId)
      if (tenant.error) return sendProjectsResult(res, tenant)
      const actor = await resolveProjectActor(req, res, tenant.data.id)
      const board = await releaseQueuesForBoard(tenant.data.id, actor)
      return board
        ? sendProjectsResult(res, { data: board, error: null })
        : sendProjectsError(res, 'projects/forbidden')
    }
  )
  for (const action of [
    'claim',
    'renew',
    'release',
    'enqueue',
    'finish',
  ] as const) {
    router.post(
      `/delivery/release-queues/:repositoryId/${action}`,
      manage,
      async (req, res) => {
        const person = getSessionPrincipal(res)
        if (
          !person?.permissions.includes('releases.manage') ||
          (action === 'finish' &&
            !person.permissions.includes('deployments.promote'))
        )
          return sendProjectsError(res, 'projects/forbidden')
        const params = paramsSchema.safeParse(req.params)
        if (!params.success)
          return sendProjectsError(res, 'projects/invalid-request')
        const { organizationId, repositoryId } = params.data
        const tenant = await resolveEnabledTenant(organizationId)
        if (tenant.error) return sendProjectsResult(res, tenant)
        const actor = await resolveProjectActor(req, res, tenant.data.id)
        const invoke = async (
          operation: Parameters<typeof changeReleaseQueue>[4]
        ) =>
          sendProjectsResult(
            res,
            await changeReleaseQueue(
              tenant.data.id,
              repositoryId,
              person.userId,
              actor,
              operation
            )
          )
        if (action === 'claim') {
          const input = releaseQueueClaimSchema.safeParse(req.body)
          if (input.success) return invoke({ action, input: input.data })
        } else if (action === 'enqueue') {
          const input = releaseQueueEnqueueSchema.safeParse(req.body)
          if (input.success) return invoke({ action, input: input.data })
        } else if (action === 'finish') {
          const input = releaseQueueFinishSchema.safeParse(req.body)
          if (input.success) return invoke({ action, input: input.data })
        } else {
          const input = releaseQueueLeaseSchema.safeParse(req.body)
          if (input.success) return invoke({ action, input: input.data })
        }
        return sendProjectsError(res, 'projects/invalid-request')
      }
    )
  }
  return router
}
