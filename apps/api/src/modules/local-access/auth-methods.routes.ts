import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { authProviderKind } from '../../configuration/authentication.js'
import { providerSelections } from '../../configuration/providers.js'
import { oidcConfiguration } from '../../configuration/authentication.js'
import {
  beginOidcSignIn,
  completeOidcSignIn,
  OidcError,
} from '../../providers/identity/oidc.js'
import { sendProjectsError } from '../../http/result.js'

const beginSchema = z.strictObject({
  returnTo: z.string().max(2000).optional(),
})
const completeSchema = z.strictObject({
  code: z.string().min(1).max(4096),
  state: z.string().min(1).max(512),
  transaction: z.string().min(1).max(8192),
})

const enabled = () =>
  providerSelections().identity === 'local' && authProviderKind() === 'oidc'

/** Sign-in discovery and OIDC sign-in for Projects Community. */
export function createAuthMethodsRouter() {
  const router = Router()
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      data: null,
      error: {
        code: 'projects/login-rate-limited',
        message: 'Too many sign-in attempts. Try again later.',
      },
    },
  })
  router.get('/v1/auth/methods', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    // Hosted identity renders its own embedded flows; Community lists its own.
    if (providerSelections().identity !== 'local')
      return res.json({ data: { methods: [] }, error: null })
    const methods: Array<
      { kind: 'password' } | { kind: 'oidc'; label: string }
    > = [{ kind: 'password' }]
    if (enabled())
      methods.push({
        kind: 'oidc',
        label: oidcConfiguration(process.env).label,
      })
    return res.json({ data: { methods }, error: null })
  })
  router.post('/v1/auth/oidc/begin', limit, async (req, res) => {
    if (!enabled()) return res.sendStatus(404)
    const input = beginSchema.safeParse(req.body ?? {})
    if (!input.success)
      return sendProjectsError(res, 'projects/invalid-request')
    try {
      const begin = await beginOidcSignIn(input.data.returnTo ?? '/')
      res.setHeader('Cache-Control', 'no-store')
      return res.json({ data: begin, error: null })
    } catch (error) {
      if (error instanceof OidcError)
        return sendProjectsError(res, 'projects/sign-in-unavailable')
      throw error
    }
  })
  router.post('/v1/auth/oidc/complete', limit, async (req, res) => {
    if (!enabled()) return res.sendStatus(404)
    const input = completeSchema.safeParse(req.body)
    if (!input.success)
      return sendProjectsError(res, 'projects/invalid-request')
    try {
      const session = await completeOidcSignIn(input.data)
      res.setHeader('Cache-Control', 'no-store')
      return res.json({ data: session, error: null })
    } catch (error) {
      if (!(error instanceof OidcError)) throw error
      // Reasons are returned as a stable code for the sign-in page; never token content.
      if (error.reason === 'provider-error')
        return sendProjectsError(res, 'projects/sign-in-unavailable')
      return res.status(error.reason === 'no-organization' ? 403 : 401).json({
        data: null,
        error: { code: 'projects/unauthorized', message: error.reason },
      })
    }
  })
  return router
}
