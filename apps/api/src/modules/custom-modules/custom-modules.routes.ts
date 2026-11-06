import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './custom-modules.controller.js'

export function createCustomModulesRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/custom-modules',
    [requireInternalKey, requireModules('custom-data')],
    controller.listModules
  )
  router.post(
    '/custom-modules',
    [requireInternalKey, requireModules('custom-data')],
    controller.createModule
  )
  router.get(
    '/custom-modules/by-key/:moduleKey',
    [requireInternalKey, requireModules('custom-data')],
    controller.retrieveModuleByKey
  )
  router.get(
    '/custom-modules/:moduleId',
    [requireInternalKey, requireModules('custom-data')],
    controller.retrieveModule
  )
  router.patch(
    '/custom-modules/:moduleId',
    [requireInternalKey, requireModules('custom-data')],
    controller.updateModule
  )
  router.delete(
    '/custom-modules/:moduleId',
    [requireInternalKey, requireModules('custom-data')],
    controller.removeModule
  )

  router.get(
    '/custom-modules/:moduleId/fields',
    [requireInternalKey, requireModules('custom-data')],
    controller.listFields
  )
  router.post(
    '/custom-modules/:moduleId/fields',
    [requireInternalKey, requireModules('custom-data')],
    controller.createField
  )
  router.patch(
    '/custom-modules/:moduleId/fields/:fieldId',
    [requireInternalKey, requireModules('custom-data')],
    controller.updateField
  )
  router.delete(
    '/custom-modules/:moduleId/fields/:fieldId',
    [requireInternalKey, requireModules('custom-data')],
    controller.removeField
  )

  router.get(
    '/custom-modules/:moduleId/statuses',
    [requireInternalKey, requireModules('custom-data')],
    controller.listStatuses
  )
  router.post(
    '/custom-modules/:moduleId/statuses',
    [requireInternalKey, requireModules('custom-data')],
    controller.createStatus
  )
  router.patch(
    '/custom-modules/:moduleId/statuses/reorder',
    [requireInternalKey, requireModules('custom-data')],
    controller.reorderStatuses
  )
  router.patch(
    '/custom-modules/:moduleId/statuses/:statusId',
    [requireInternalKey, requireModules('custom-data')],
    controller.updateStatus
  )
  router.delete(
    '/custom-modules/:moduleId/statuses/:statusId',
    [requireInternalKey, requireModules('custom-data')],
    controller.removeStatus
  )

  router.get(
    '/custom-modules/:moduleId/records',
    [requireInternalKey, requireModules('custom-data')],
    controller.listRecords
  )
  router.post(
    '/custom-modules/:moduleId/records',
    [requireInternalKey, requireModules('custom-data')],
    controller.createRecord
  )
  router.get(
    '/custom-modules/:moduleId/records/:recordId',
    [requireInternalKey, requireModules('custom-data')],
    controller.retrieveRecord
  )
  router.patch(
    '/custom-modules/:moduleId/records/:recordId',
    [requireInternalKey, requireModules('custom-data')],
    controller.updateRecord
  )
  router.delete(
    '/custom-modules/:moduleId/records/:recordId',
    [requireInternalKey, requireModules('custom-data')],
    controller.removeRecord
  )

  router.get(
    '/custom-modules/:moduleId/records/:recordId/links',
    [requireInternalKey, requireModules('custom-data')],
    controller.listLinks
  )
  router.post(
    '/custom-modules/:moduleId/records/:recordId/links',
    [requireInternalKey, requireModules('custom-data')],
    controller.createLink
  )
  router.delete(
    '/custom-modules/:moduleId/records/:recordId/links/:linkId',
    [requireInternalKey, requireModules('custom-data')],
    controller.removeLink
  )

  router.get(
    '/custom-modules/:moduleId/reports/by-status',
    [requireInternalKey, requireModules('reports', 'custom-data')],
    controller.getStatusReport
  )
  router.get(
    '/custom-modules/:moduleId/reports/by-field',
    [requireInternalKey, requireModules('reports', 'custom-data')],
    controller.getFieldReport
  )
  router.get(
    '/custom-modules/:moduleId/reports/created',
    [requireInternalKey, requireModules('reports', 'custom-data')],
    controller.getCreatedReport
  )

  router.get('/dashboard-widgets', requireInternalKey, controller.listWidgets)
  router.post('/dashboard-widgets', requireInternalKey, controller.createWidget)
  router.patch(
    '/dashboard-widgets/:widgetId',
    requireInternalKey,
    controller.updateWidget
  )
  router.delete(
    '/dashboard-widgets/:widgetId',
    requireInternalKey,
    controller.removeWidget
  )

  return router
}
