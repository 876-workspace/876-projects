import { Router, type Request, type Response } from 'express'

import { getLogger } from '../../platform/logger.js'
import {
  runRuntimePayloadRetention,
  type RuntimePayloadArchiveResult,
} from '../runtime/runtime.event-retention.js'
import { requireInternalKeyOrCron } from '../../http/internal-auth.js'
import { expireAgentArtifacts } from './agent-capture.retention-service.js'

const log = getLogger('agent-retention')

async function expire(_req: Request, res: Response) {
  const result = await expireAgentArtifacts()
  let runtimePayloadArchive: RuntimePayloadArchiveResult | { state: 'failed' }
  try {
    runtimePayloadArchive = await runRuntimePayloadRetention()
    if (runtimePayloadArchive.state === 'invalid-policy')
      log.warn({
        msg: 'Runtime payload archival is disabled: invalid hot-retention setting',
      })
  } catch {
    runtimePayloadArchive = { state: 'failed' }
    log.warn({
      msg: 'Runtime payload archival failed; agent artifact retention result is unchanged',
    })
  }
  return res.json({ data: { ...result, runtimePayloadArchive }, error: null })
}

export function createAgentCaptureInternalRouter(): Router {
  const router = Router()
  router.get('/agent-artifact-retention', requireInternalKeyOrCron, expire)
  return router
}
