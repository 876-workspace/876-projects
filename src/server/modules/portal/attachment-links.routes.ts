import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './attachment-links.controller.js'

export function createAttachmentLinksRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    [requireInternalKey, requireModules('client-portal')],
    controller.listAttachments
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('client-portal')],
    controller.createAttachment
  )
  router.get(
    '/:attachmentId',
    [requireInternalKey, requireModules('client-portal')],
    controller.retrieveAttachment
  )
  router.patch(
    '/:attachmentId',
    [requireInternalKey, requireModules('client-portal')],
    controller.updateAttachment
  )
  router.delete(
    '/:attachmentId',
    [requireInternalKey, requireModules('client-portal')],
    controller.removeAttachment
  )
  router.patch(
    '/:attachmentId/client-visibility',
    [requireInternalKey, requireModules('client-portal')],
    controller.setVisibility
  )

  return router
}
