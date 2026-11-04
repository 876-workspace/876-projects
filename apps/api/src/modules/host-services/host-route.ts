import type { Router } from 'express'
import type { z } from 'zod'
import type { ClientApiResult } from '@876/projects/shared/core/client/index'
import { getError } from '@876/projects/shared/core/lib/errors/index'
import { requireInternalKey } from '../../http/internal-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import type { HostContext } from './host-context.js'

/** Each operation has a fixed route, input contract, and service function. */
export function hostRoute<S extends z.ZodType>(
  router: Router,
  path: string,
  schema: S,
  operation: (
    input: z.output<S>,
    context: HostContext
  ) => Promise<ClientApiResult<unknown>>
) {
  router.post(path, requireInternalKey, async (req, res) => {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success)
      return sendProjectsError(res, 'projects/invalid-request')
    const result = await operation(parsed.data, {
      accessToken: req.header('x-projects-user-token'),
      organizationId: req.header('x-projects-organization-id') ?? '',
      actorUserId: req.header('x-projects-actor-user-id'),
      requestId: req.header('x-request-id'),
    })
    if (result.error) {
      return sendProjectsResult(res, {
        ...getError(result.error.code),
        ...result.error,
      })
    }
    return res.json(result)
  })
}
