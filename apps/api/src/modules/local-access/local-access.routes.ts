import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { providerSelections } from '../../configuration/providers.js'
import cors from 'cors'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'
import { Readable } from 'node:stream'
import { z } from 'zod'
import {
  loginLocal,
  verifyLocalSession,
} from '../../providers/identity/local-auth.js'
import { localIdentityRepository } from '../../providers/identity/local.repository.js'
import {
  LOCAL_STORAGE_MAX_BYTES,
  putLocalFile,
  readLocalFile,
  verifyLocalStorageUrl,
} from '../../providers/storage/local.js'
import {
  readBoundedStream,
  StreamLimitExceededError,
} from '../../platform/read-bounded-stream.js'
import { sendProjectsError } from '../../http/result.js'

const diskEnabled = () => providerSelections().storage === 'local'
const credentialsSchema = z.strictObject({
  email: z.email(),
  password: z.string().min(1).max(1024),
  organizationId: z.string().min(1),
})

export function createLocalAuthRouter() {
  const router = Router()
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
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
  router.post('/local/auth/login', loginLimit, async (req, res) => {
    if (providerSelections().identity !== 'local') return res.sendStatus(404)
    const input = credentialsSchema.safeParse(req.body)
    if (!input.success)
      return sendProjectsError(res, 'projects/invalid-request')
    const session = await loginLocal(
      input.data.email,
      input.data.password,
      input.data.organizationId
    )
    if (!session) return sendProjectsError(res, 'projects/unauthorized')
    res.setHeader('Cache-Control', 'no-store')
    return res.json({ data: session, error: null })
  })
  router.post('/local/auth/logout', async (req, res) => {
    if (providerSelections().identity !== 'local') return res.sendStatus(404)
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
    const session = await verifyLocalSession(token)
    if (!session) return sendProjectsError(res, 'projects/unauthorized')
    await localIdentityRepository.revokeSession(session.sessionId)
    return res.json({ data: { revoked: true }, error: null })
  })
  router.get('/local/auth/session', async (req, res) => {
    if (providerSelections().identity !== 'local') return res.sendStatus(404)
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
    const session = await verifyLocalSession(token)
    if (!session) return sendProjectsError(res, 'projects/unauthorized')
    const [user, organization, membership] = await Promise.all([
      localIdentityRepository.user(session.userId),
      localIdentityRepository.organization(session.organizationId),
      localIdentityRepository.membership(
        session.organizationId,
        session.userId
      ),
    ])
    if (!user || !organization || !membership)
      return sendProjectsError(res, 'projects/unauthorized')
    res.setHeader('Cache-Control', 'no-store')
    return res.json({
      data: {
        user: {
          id: user.id,
          email: user.email,
          firstName: user.name,
          lastName: null,
          avatar: null,
        },
        organization: {
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
          role: membership.role,
        },
      },
      error: null,
    })
  })
  return router
}

/** Mounted before JSON parsing: uploaded JSON files must remain exact bytes. */
export function createLocalStorageRouter() {
  const router = Router()
  router.use(
    '/local/storage',
    cors({
      origin: projectsWebOrigin(process.env),
      methods: ['GET', 'PUT', 'OPTIONS'],
    })
  )
  router.put('/local/storage/:id/upload', async (req, res) => {
    if (!diskEnabled()) return res.sendStatus(404)
    const { id } = req.params
    if (
      !verifyLocalStorageUrl(
        id,
        'upload',
        String(req.query.expires ?? ''),
        String(req.query.signature ?? '')
      )
    )
      return sendProjectsError(res, 'projects/forbidden')
    try {
      const bytes = await readBoundedStream(
        Readable.toWeb(req) as ReadableStream<Uint8Array>,
        LOCAL_STORAGE_MAX_BYTES
      )
      const result = await putLocalFile(
        id,
        bytes,
        req.header('content-type') ?? ''
      )
      return res.status(result.error ? 400 : 200).json(result)
    } catch (error) {
      if (error instanceof StreamLimitExceededError) return res.sendStatus(413)
      throw error
    }
  })
  router.get('/local/storage/:id/read', async (req, res) => {
    if (!diskEnabled()) return res.sendStatus(404)
    const { id } = req.params
    if (
      !verifyLocalStorageUrl(
        id,
        'read',
        String(req.query.expires ?? ''),
        String(req.query.signature ?? '')
      )
    )
      return sendProjectsError(res, 'projects/forbidden')
    const file = await readLocalFile(id)
    if (!file) return res.sendStatus(404)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', file.contentType)
    res.setHeader('Content-Disposition', 'attachment')
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    return res.send(file.bytes)
  })
  return router
}
