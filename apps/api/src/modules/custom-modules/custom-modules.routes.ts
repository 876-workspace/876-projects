import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as form from './custom-module-form.controller.js'
import { updateDetailLayout } from './custom-module-detail-layout.controller.js'
import * as controller from './custom-modules.controller.js'
import { customRecordList } from './custom-record-list.js'

export function createCustomModulesRouter(): Router {
  const router = Router({ mergeParams: true })
  const orgScope = attachOrganizationProjectScope()
  const guard = [requireInternalKey, requireModules('custom-data'), orgScope]
  const reportGuard = [
    requireInternalKey,
    requireModules('reports', 'custom-data'),
    orgScope,
  ]
  const widgetGuard = [requireInternalKey, orgScope]

  routeResourceList(
    router,
    '/custom-module-records/:moduleKey',
    guard,
    customRecordList
  )

  router.get('/custom-modules', guard, controller.listModules)
  router.post('/custom-modules', guard, controller.createModule)
  router.get(
    '/custom-modules/by-key/:moduleKey',
    guard,
    controller.retrieveModuleByKey
  )
  router.get('/custom-modules/:moduleId', guard, controller.retrieveModule)
  router.patch('/custom-modules/:moduleId', guard, controller.updateModule)
  router.delete('/custom-modules/:moduleId', guard, controller.removeModule)

  const formScope = '/custom-modules/:moduleId/intake-form'
  const formSettings = requireInternalKeyOrSession({ module: 'custom-data', permission: 'settings.edit' })
  const formSubmitter = requireInternalKeyOrSession({ module: 'custom-data', permission: 'projects.edit' })
  router.get(`${formScope}/settings`, formSettings, form.retrieveSettings)
  router.put(`${formScope}/settings`, formSettings, form.updateSettings)
  router.get(formScope, formSubmitter, form.retrieveForm)
  router.post(formScope, formSubmitter, form.submitForm)
  router.put(
    '/custom-modules/:moduleId/detail-layout',
    requireInternalKeyOrSession({ module: 'custom-data', permission: 'settings.edit' }),
    updateDetailLayout
  )

  router.get('/custom-modules/:moduleId/fields', guard, controller.listFields)
  router.post('/custom-modules/:moduleId/fields', guard, controller.createField)
  router.patch(
    '/custom-modules/:moduleId/fields/:fieldId',
    guard,
    controller.updateField
  )
  router.delete(
    '/custom-modules/:moduleId/fields/:fieldId',
    guard,
    controller.removeField
  )

  router.get(
    '/custom-modules/:moduleId/statuses',
    guard,
    controller.listStatuses
  )
  router.post(
    '/custom-modules/:moduleId/statuses',
    guard,
    controller.createStatus
  )
  router.patch(
    '/custom-modules/:moduleId/statuses/reorder',
    guard,
    controller.reorderStatuses
  )
  router.patch(
    '/custom-modules/:moduleId/statuses/:statusId',
    guard,
    controller.updateStatus
  )
  router.delete(
    '/custom-modules/:moduleId/statuses/:statusId',
    guard,
    controller.removeStatus
  )

  router.get('/custom-modules/:moduleId/records', guard, controller.listRecords)
  router.post(
    '/custom-modules/:moduleId/records',
    guard,
    controller.createRecord
  )
  router.get(
    '/custom-modules/:moduleId/records/:recordId',
    guard,
    controller.retrieveRecord
  )
  router.patch(
    '/custom-modules/:moduleId/records/:recordId',
    guard,
    controller.updateRecord
  )
  router.delete(
    '/custom-modules/:moduleId/records/:recordId',
    guard,
    controller.removeRecord
  )

  const automationButtonGuard = [requireInternalKey, requireModules('custom-data', 'automation'), orgScope]
  router.get('/custom-modules/:moduleId/records/:recordId/automation-buttons', automationButtonGuard, controller.listRecordButtons)
  router.post('/custom-modules/:moduleId/records/:recordId/automation-buttons', automationButtonGuard, controller.runRecordButton)

  router.get(
    '/custom-modules/:moduleId/records/:recordId/links',
    guard,
    controller.listLinks
  )
  router.post(
    '/custom-modules/:moduleId/records/:recordId/links',
    guard,
    controller.createLink
  )
  router.delete(
    '/custom-modules/:moduleId/records/:recordId/links/:linkId',
    guard,
    controller.removeLink
  )

  router.get(
    '/custom-modules/:moduleId/reports/by-status',
    reportGuard,
    controller.getStatusReport
  )
  router.get(
    '/custom-modules/:moduleId/reports/by-field',
    reportGuard,
    controller.getFieldReport
  )
  router.get(
    '/custom-modules/:moduleId/reports/created',
    reportGuard,
    controller.getCreatedReport
  )

  router.get('/dashboard-widgets', widgetGuard, controller.listWidgets)
  router.post('/dashboard-widgets', widgetGuard, controller.createWidget)
  router.patch(
    '/dashboard-widgets/:widgetId',
    widgetGuard,
    controller.updateWidget
  )
  router.delete(
    '/dashboard-widgets/:widgetId',
    widgetGuard,
    controller.removeWidget
  )

  return router
}
