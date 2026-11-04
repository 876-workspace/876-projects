import { Router, type Request, type Response } from 'express'

import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { expireAgentArtifacts } from './agent-capture.retention-service.js'

async function expire(_req: Request, res: Response) {
  const result = await expireAgentArtifacts()
  return res.json({ data: result, error: null })
}

export function createAgentCaptureInternalRouter(): Router {
  const router = Router()
  router.get('/agent-artifact-retention', requireInternalKeyOrCron, expire)
  return router
}
