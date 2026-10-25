import { Router } from 'express'
import { z } from 'zod'
import { providers } from '../../providers/index.js'
import { sendProjectsError } from '../../http/result.js'

const exchangeSchema = z.strictObject({
  audience: z.literal('projects'),
  organizationId: z.string().min(1).optional(),
})

export function createServiceTokenRouter() {
  const router = Router()
  // Unauthenticated bootstrap: the presented key is verified by Core itself.
  router.post('/service-tokens', async (req, res) => {
    const input = exchangeSchema.safeParse(req.body)
    const key = req.header('x-876-api-key')?.trim()
    if (!input.success)
      return sendProjectsError(res, 'projects/invalid-request')
    if (!key) return sendProjectsError(res, 'projects/unauthorized')
    const result = await providers.identity.exchangeProjectsServiceToken(
      key,
      input.data
    )
    return res.status(result.status).json(result.payload)
  })
  return router
}
