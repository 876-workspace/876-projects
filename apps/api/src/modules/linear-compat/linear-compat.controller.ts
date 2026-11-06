import type { Request, Response } from 'express'

import { getIntegrationContext } from '../integration/index.js'
import { sendProjectsError } from '../../http/result.js'
import { executeLinearCompat } from './linear-compat.service.js'
import { linearCompatRequestSchema } from './linear-compat.schemas.js'

export async function postGraphql(req: Request, res: Response) {
  const context = getIntegrationContext(req)
  if (!context) return sendProjectsError(res, 'projects/unauthorized')
  const parsed = linearCompatRequestSchema.safeParse(req.body)
  if (!parsed.success)
    return res.status(400).json({
      errors: [
        {
          message: parsed.error.issues[0]?.message ?? 'Invalid GraphQL request.',
          extensions: { code: 'BAD_USER_INPUT' },
        },
      ],
    })
  const result = await executeLinearCompat(parsed.data, {
    organizationId: context.organizationId,
    tenantId: context.tenantId,
    clientId: context.clientId,
    clientName: context.clientName,
    scopes: context.scopes,
  })
  return res.status(200).json(result)
}
