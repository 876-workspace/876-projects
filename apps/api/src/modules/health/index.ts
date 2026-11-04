import { Router } from 'express'
import { checkDatabaseReadiness } from './health.repository.js'

export function createReadinessRouter() {
  const router = Router()
  router.get('/ready', async (_request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    try {
      await checkDatabaseReadiness()
      response.json({ data: { status: 'ready' }, error: null })
    } catch {
      response.status(503).json({
        data: null,
        error: {
          code: 'projects/not-ready',
          message: 'Projects persistence is not ready.',
        },
      })
    }
  })
  return router
}
