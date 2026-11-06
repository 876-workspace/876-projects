import { Router } from 'express'
import { updateProjectModuleStateSchema } from '@876/projects/contracts'
import {
  requireInternalKeyOrSession,
  getSessionUserId,
} from '../../http/session-auth.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { listModuleStates, updateModuleState } from './module-state.service.js'

export function createModuleStateRouter() {
  const router = Router({ mergeParams: true })
  router.get(
    '/modules',
    requireInternalKeyOrSession({ permission: 'settings.view' }),
    async (req, res) => {
      const result = await listModuleStates(String(req.params.organizationId))
      if (result.error) return sendProjectsResult(res, result)
      return sendProjectsList(
        res,
        {
          data: {
            items: result.data,
            hasMore: false,
            totalCount: result.data.length,
          },
          error: null,
        },
        req.originalUrl
      )
    }
  )
  router.patch(
    '/modules/:module',
    requireInternalKeyOrSession({ permission: 'settings.edit' }),
    async (req, res) => {
      const input = updateProjectModuleStateSchema.safeParse(req.body)
      if (!input.success)
        return sendProjectsError(res, 'projects/invalid-request')
      return sendProjectsResult(
        res,
        await updateModuleState(
          String(req.params.organizationId),
          String(req.params.module),
          input.data.isEnabled,
          getSessionUserId(res) ?? req.header('x-actor-user-id') ?? null
        )
      )
    }
  )
  return router
}
