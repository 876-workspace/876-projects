import { Router } from 'express'
import { providers } from '../../providers/index.js'
import {
  browserSessionResolver,
  parseCookieHeader,
} from '../../providers/identity/browser-session.js'

/**
 * `GET /identity/session`: resolve the browser session carried by the
 * request's cookies through the selected identity provider. The cookie is
 * the credential, so the response only restates what its holder already
 * has. 404 when the provider has no browser sessions (local identity uses
 * `/local/auth/session`), 401 when no valid session is present.
 */
export function createIdentitySessionRouter() {
  const router = Router()
  router.get('/session', async (req, res, next) => {
    try {
      res.setHeader('cache-control', 'no-store')
      const resolve = browserSessionResolver(providers.identity)
      if (!resolve) {
        res.status(404).json({
          data: null,
          error: {
            code: 'identity/browser-sessions-unsupported',
            message: 'The identity provider has no browser sessions.',
          },
        })
        return
      }
      const session = await resolve(parseCookieHeader(req.get('cookie')))
      if (!session) {
        res.status(401).json({
          data: null,
          error: { code: 'auth/unauthenticated', message: 'Not signed in.' },
        })
        return
      }
      res.json({ data: session, error: null })
    } catch (error) {
      next(error)
    }
  })
  return router
}
