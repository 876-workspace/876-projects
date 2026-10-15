import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as cycles from './cycles.controller.js'
import * as milestoneDetails from './milestone-details.controller.js'
import * as milestonePlanning from './milestone-planning.controller.js'
import { listOrganizationMilestonesController } from './milestone-list.controller.js'
import * as taskLists from './task-lists.controller.js'
import * as controller from './work-structure.controller.js'

export function createWorkStructureRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/work-item-types',
    requireInternalKey,
    controller.listWorkItemTypes
  )
  router.post(
    '/work-item-types',
    requireInternalKey,
    controller.createWorkItemType
  )
  router.get(
    '/work-item-types/:id',
    requireInternalKey,
    controller.retrieveWorkItemType
  )
  router.patch(
    '/work-item-types/:id',
    requireInternalKey,
    controller.updateWorkItemType
  )
  router.delete(
    '/work-item-types/:id',
    requireInternalKey,
    controller.removeWorkItemType
  )
  router.get(
    '/workflow-states',
    requireInternalKey,
    controller.listWorkflowStates
  )
  router.post(
    '/workflow-states',
    requireInternalKey,
    controller.createWorkflowState
  )
  router.get(
    '/workflow-states/:id',
    requireInternalKey,
    controller.retrieveWorkflowState
  )
  router.patch(
    '/workflow-states/:id',
    requireInternalKey,
    controller.updateWorkflowState
  )
  router.delete(
    '/workflow-states/:id',
    requireInternalKey,
    controller.removeWorkflowState
  )

  router.get(
    '/milestones',
    [requireInternalKey, requireModules('milestones')],
    controller.listMilestones
  )
  router.get(
    '/milestones/all',
    [requireInternalKey, requireModules('milestones')],
    listOrganizationMilestonesController
  )
  router.post(
    '/milestones',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.createMilestone
  )
  router.get(
    '/milestones/:id',
    [requireInternalKey, requireModules('milestones')],
    controller.retrieveMilestone
  )
  router.patch(
    '/milestones/:id',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.updateMilestone
  )
  router.delete(
    '/milestones/:id',
    [requireInternalKey, requireModules('milestones')],
    controller.removeMilestone
  )
  router.patch(
    '/milestones/:id/client-visibility',
    [requireInternalKey, requireModules('milestones')],
    controller.setMilestoneVisibility
  )
  router.get(
    '/milestones/:id/summary',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.retrieveSummary
  )
  router.get(
    '/milestones/:id/workspace',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.retrieveWorkspace
  )
  router.get(
    '/milestones/:id/planning',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.retrievePlanning
  )
  router.post(
    '/milestones/:id/sections',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.createSection
  )
  router.patch(
    '/milestones/:id/sections/:sectionId',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.updateSection
  )
  router.delete(
    '/milestones/:id/sections/:sectionId',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.deleteSection
  )
  router.post(
    '/milestones/:id/exit-criteria',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.createCriterion
  )
  router.patch(
    '/milestones/:id/exit-criteria/:criterionId',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.updateCriterion
  )
  router.delete(
    '/milestones/:id/exit-criteria/:criterionId',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.deleteCriterion
  )
  router.post(
    '/milestones/:id/dependencies',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.createDependency
  )
  router.delete(
    '/milestones/:id/dependencies/:dependencyId',
    [requireInternalKey, requireModules('milestones')],
    milestonePlanning.deleteDependency
  )
  router.get(
    '/milestones/:id/comments',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.listComments
  )
  router.post(
    '/milestones/:id/comments',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.createComment
  )
  router.patch(
    '/milestones/:id/comments/:commentId',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.updateComment
  )
  router.delete(
    '/milestones/:id/comments/:commentId',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.removeComment
  )
  router.patch(
    '/milestones/:id/comments/:commentId/client-visibility',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.setCommentVisibility
  )
  router.get(
    '/milestones/:id/events',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.listEvents
  )
  router.get(
    '/milestones/:id/custom-field-values',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.listCustomFieldValues
  )
  router.put(
    '/milestones/:id/custom-field-values',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.setCustomFieldValues
  )
  router.post(
    '/milestones/:id/clone',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.cloneMilestone
  )

  router.get(
    '/milestone-custom-fields',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.listCustomFields
  )
  router.post(
    '/milestone-custom-fields',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.createCustomField
  )
  router.patch(
    '/milestone-custom-fields/:fieldId',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.updateCustomField
  )
  router.delete(
    '/milestone-custom-fields/:fieldId',
    [requireInternalKey, requireModules('milestones')],
    milestoneDetails.removeCustomField
  )

  router.get('/custom-fields', requireInternalKey, controller.listCustomFields)
  router.post(
    '/custom-fields',
    requireInternalKey,
    controller.createCustomField
  )
  router.get(
    '/custom-fields/:id',
    requireInternalKey,
    controller.retrieveCustomField
  )
  router.patch(
    '/custom-fields/:id',
    requireInternalKey,
    controller.updateCustomField
  )
  router.delete(
    '/custom-fields/:id',
    requireInternalKey,
    controller.removeCustomField
  )
  router.get('/presets', requireInternalKey, controller.listPresets)
  router.post('/presets/apply', requireInternalKey, controller.applyPreset)

  router.get(
    '/projects/:projectId/task-lists',
    [requireInternalKey, requireModules('projects')],
    taskLists.listTaskLists
  )
  router.post(
    '/projects/:projectId/task-lists',
    [requireInternalKey, requireModules('projects')],
    taskLists.createTaskList
  )
  router.put(
    '/projects/:projectId/task-lists/order',
    [requireInternalKey, requireModules('projects')],
    taskLists.reorderTaskLists
  )
  router.get(
    '/projects/:projectId/work-breakdown',
    [requireInternalKey, requireModules('projects')],
    taskLists.workBreakdown
  )
  router.get(
    '/task-lists/:id',
    [requireInternalKey, requireModules('projects')],
    taskLists.retrieveTaskList
  )
  router.patch(
    '/task-lists/:id',
    [requireInternalKey, requireModules('projects')],
    taskLists.updateTaskList
  )
  router.delete(
    '/task-lists/:id',
    [requireInternalKey, requireModules('projects')],
    taskLists.removeTaskList
  )
  router.post(
    '/task-lists/:id/archive',
    [requireInternalKey, requireModules('projects')],
    taskLists.archiveTaskList
  )
  router.post(
    '/task-lists/:id/restore',
    [requireInternalKey, requireModules('projects')],
    taskLists.restoreTaskList
  )
  router.post(
    '/task-lists/:id/issues',
    [requireInternalKey, requireModules('projects')],
    taskLists.moveIssues
  )

  router.get(
    '/cycles',
    [requireInternalKey, requireModules('cycles')],
    cycles.listCycles
  )
  router.post(
    '/cycles',
    [requireInternalKey, requireModules('cycles')],
    cycles.createCycle
  )
  router.get(
    '/cycles/:id',
    [requireInternalKey, requireModules('cycles')],
    cycles.retrieveCycle
  )
  router.patch(
    '/cycles/:id',
    [requireInternalKey, requireModules('cycles')],
    cycles.updateCycle
  )
  router.delete(
    '/cycles/:id',
    [requireInternalKey, requireModules('cycles')],
    cycles.removeCycle
  )
  router.post(
    '/cycles/:id/issues',
    [requireInternalKey, requireModules('cycles')],
    cycles.assignIssues
  )
  router.delete(
    '/cycles/:id/issues/:issueId',
    [requireInternalKey, requireModules('cycles')],
    cycles.unassignIssue
  )
  return router
}

export function createCustomFieldValuesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.listCustomFieldValues
  )
  router.put(
    '/',
    [requireInternalKey, requireModules('issues')],
    controller.setCustomFieldValue
  )
  router.delete(
    '/:id',
    [requireInternalKey, requireModules('issues')],
    controller.clearCustomFieldValue
  )
  return router
}
