import { Router } from 'express'
import { createWorkspaceAnnouncementSchema } from '@876/projects/contracts'
import {
  requireInternalKeyOrSession,
  getSessionUserId,
} from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  createAnnouncement,
  listAnnouncements,
  withdrawAnnouncement,
} from './service.js'

export function createWorkspaceAnnouncementsRouter() {
  const router = Router({ mergeParams: true })
  const view = requireInternalKeyOrSession({ permission: 'projects.view' })
  const manage = requireInternalKeyOrSession({ permission: 'settings.edit' })
  router.get('/visible', view, async (req, res) => {
    res.set('Cache-Control', 'private, no-store')
    return sendProjectsResult(
      res,
      await listAnnouncements(String(req.params.organizationId), true)
    )
  })
  router.get('/', manage, async (req, res) => {
    res.set('Cache-Control', 'private, no-store')
    return sendProjectsResult(
      res,
      await listAnnouncements(String(req.params.organizationId), false)
    )
  })
  router.post('/', manage, async (req, res) => {
    const input = createWorkspaceAnnouncementSchema.safeParse(req.body)
    if (!input.success)
      return sendProjectsError(res, 'projects/invalid-request')
    return sendProjectsResult(
      res,
      await createAnnouncement(
        String(req.params.organizationId),
        input.data,
        getSessionUserId(res) ?? req.header('x-actor-user-id') ?? null
      ),
      201
    )
  })
  router.post('/:announcementId/withdraw', manage, async (req, res) => {
    return sendProjectsResult(
      res,
      await withdrawAnnouncement(
        String(req.params.organizationId),
        String(req.params.announcementId)
      )
    )
  })
  return router
}
