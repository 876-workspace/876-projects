import { Router, type Request, type Response } from 'express'
import { acquireOperationLockSchema, operationLockLeaseSchema } from '@876/projects/contracts'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { changeLock, listLocks } from './delivery.locks-service.js'

export function createOperationLocksRouter() {
  const router = Router({ mergeParams: true })
  router.get('/delivery/operation-locks', [requireInternalKey, requireModules('delivery')], async (req: Request, res: Response) => {
    return sendProjectsResult(res, await listLocks(String(req.params.organizationId)))
  })
  for (const action of ['acquire', 'renew', 'release'] as const) {
    router.post(`/delivery/operation-locks/${action}`, [requireInternalKey, requireModules('delivery')], async (req: Request, res: Response) => {
      const parsed = (action === 'acquire' ? acquireOperationLockSchema : operationLockLeaseSchema).safeParse(req.body)
      if (!parsed.success) return sendProjectsError(res, 'projects/invalid-request')
      return sendProjectsResult(res, await changeLock(String(req.params.organizationId), action, parsed.data,
        res.locals.projectsDelegation?.executionId))
    })
  }
  return router
}
