import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { viewOr } from '../list-views/resource-list.js'
import { labelList } from './label-view.js'
import * as controller from './labels.controller.js'

export function createLabelsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    [requireInternalKey, requireModules('issues')],
    viewOr(labelList.list, controller.list)
  )
  router.get(
    '/counts',
    [requireInternalKey, requireModules('issues')],
    labelList.counts
  )
  router.get(
    '/view-fields',
    [requireInternalKey, requireModules('issues')],
    labelList.viewFields
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.create
  )
  router.get(
    '/:labelId',
    [requireInternalKey, requireModules('issues')],
    controller.retrieve
  )
  router.patch(
    '/:labelId',
    [requireInternalKey, requireModules('issues')],
    controller.update
  )
  router.delete(
    '/:labelId',
    [requireInternalKey, requireModules('issues')],
    controller.remove
  )

  return router
}
