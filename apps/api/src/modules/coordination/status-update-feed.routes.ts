import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import { z } from 'zod'
import {
  statusUpdateFeedChangeSchema,
  statusUpdateFeedQuerySchema,
} from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  getSessionPrincipal,
  requireInternalKeyOrSession,
} from '../../http/session-auth.js'
import { asksForView } from '../list-views/resource-list.js'
import { resolveProjectActor } from '../software/project-access.js'
import { resolveTenant } from '../tenants/index.js'
import {
  listStatusUpdateFeed,
  readFeedUpdate,
  setUpdateFollowing,
} from './status-update-feed.service.js'
import { updateList } from './status-update-view.js'

const params = z.object({ organizationId: z.string().trim().min(1) })

async function viewer(req: Request, res: Response) {
  const { organizationId } = params.parse(req.params)
  const session = getSessionPrincipal(res)
  if (
    !session ||
    session.organizationId !== organizationId ||
    !session.permissions.includes('projects.view')
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const [tenant, actor] = await Promise.all([
    resolveTenant(organizationId),
    resolveProjectActor(req, res),
  ])
  if (
    !tenant ||
    actor.kind !== 'person' ||
    actor.denied ||
    actor.userId !== session.userId
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  res.setHeader('Cache-Control', 'private, no-store')
  return { tenantId: tenant.id, actor }
}

export function createStatusUpdateFeedRouter() {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    })
  )
  // A person's own session only, as for the feed itself.
  const signedIn: RequestHandler = async (req, res, next) => {
    if (await viewer(req, res)) next()
  }
  router.get('/counts', signedIn, updateList.counts)
  router.get('/view-fields', signedIn, updateList.viewFields)
  router.get('/', async (req, res) => {
    const access = await viewer(req, res)
    if (!access) return
    if (asksForView(req)) return updateList.list(req, res)
    return sendProjectsResult(
      res,
      await listStatusUpdateFeed(
        access,
        statusUpdateFeedQuerySchema.parse(req.query)
      )
    )
  })
  router.get('/:updateId', async (req, res) => {
    const access = await viewer(req, res)
    if (!access) return
    const updateId = z
      .string()
      .trim()
      .min(1)
      .max(128)
      .parse(req.params.updateId)
    return sendProjectsResult(res, await readFeedUpdate(access, updateId))
  })
  router.put('/following', async (req, res) => {
    const access = await viewer(req, res)
    if (!access) return
    return sendProjectsResult(
      res,
      await setUpdateFollowing(
        access,
        statusUpdateFeedChangeSchema.parse(req.body)
      )
    )
  })
  return router
}
