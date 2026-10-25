import type { Router } from 'express'
import type { z } from 'zod'
import { requireInternalKey } from '../../http/internal-auth.js'
import { sendProjectsError } from '../../http/result.js'
import type { HostContext } from './host-context.js'

/** Each operation has a fixed route, input contract, and service function. */
export function hostRoute<S extends z.ZodType>(
  router: Router,
  path: string,
  schema: S,
  operation: (input: z.output<S>, context: HostContext) => Promise<unknown>
) {
  router.post(path, requireInternalKey, async (req, res) => {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success)
      return sendProjectsError(res, 'projects/invalid-request')
    return res.json(
      await operation(parsed.data, {
        accessToken: req.header('x-projects-user-token'),
        organizationId: req.header('x-projects-organization-id') ?? '',
        actorUserId: req.header('x-projects-actor-user-id'),
        requestId: req.header('x-request-id'),
      })
    )
  })
}
