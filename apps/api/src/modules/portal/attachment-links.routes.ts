import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import * as controller from './attachment-links.controller.js'

export function createAttachmentLinksRouter(): Router {
  const router = Router({ mergeParams: true })
  const guard = [
    requireInternalKey,
    requireModules('client-portal'),
    requireProjectAccessByMethod,
  ]

  router.get('/', guard, controller.listAttachments)
  router.post('/', guard, controller.createAttachment)
  router.get('/:attachmentId', guard, controller.retrieveAttachment)
  router.patch('/:attachmentId', guard, controller.updateAttachment)
  router.delete('/:attachmentId', guard, controller.removeAttachment)
  router.patch(
    '/:attachmentId/client-visibility',
    guard,
    controller.setVisibility
  )

  return router
}
