import { Router, raw } from 'express'
import { AUTH_PENDING_HEADER } from '@876/projects/auth'
import {
  buildSafeBridgePath,
  getSetCookies,
} from '@876/projects/shared/core/fetch/bridge'
import { providers } from '../../providers/index.js'

/** Bounded auth bridge; the identity provider owns authentication and cookies. */
export function createAuthRouter() {
  const router = Router()
  router.use(raw({ type: () => true, limit: '1mb' }))
  router.use(async (req, res, next) => {
    try {
      if (!['GET', 'POST'].includes(req.method)) {
        res.sendStatus(405)
        return
      }
      const [pathname, query = ''] = req.url.split('?')
      const path = buildSafeBridgePath(
        '/auth',
        pathname.split('/').filter(Boolean).map(decodeURIComponent)
      )
      if (!path) {
        res.sendStatus(404)
        return
      }
      const headers = new Headers()
      for (const key of [
        'content-type',
        'cookie',
        'x-request-id',
        'x-876-origin',
        'x-876-api-key',
        'x-876-device',
        AUTH_PENDING_HEADER,
        'user-agent',
      ]) {
        const value = req.get(key)
        if (value) headers.set(key, value)
      }
      headers.set('x-876-realm', 'enterprise')
      const response = await providers.identity.proxyAuth(path, {
        method: req.method,
        headers,
        body: Buffer.isBuffer(req.body) ? req.body : undefined,
        search: query ? `?${query}` : '',
      })
      const contentType = response.headers.get('content-type')
      if (contentType) res.setHeader('content-type', contentType)
      const location = response.headers.get('location')
      if (location) res.setHeader('location', location)
      const pending = response.headers.get(AUTH_PENDING_HEADER)
      if (pending) res.setHeader(AUTH_PENDING_HEADER, pending)
      const cookies = getSetCookies(response.headers)
      if (cookies.length) res.setHeader('set-cookie', cookies)
      res
        .status(response.status)
        .send(Buffer.from(await response.arrayBuffer()))
    } catch (error) {
      next(error)
    }
  })
  return router
}
