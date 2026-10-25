import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import * as cycles from './cycles.controller.js'
import * as goalDetails from './goal-details.controller.js'
import * as goalPlanning from './goal-planning.controller.js'
import { listOrganizationGoalsController } from './goal-list.controller.js'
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
    '/goals',
    [requireInternalKey, requireModules('goals')],
    controller.listGoals
  )
  router.get(
    '/goals/all',
    [requireInternalKey, requireModules('goals')],
    listOrganizationGoalsController
  )
  router.post(
    '/goals',
    [requireInternalKey, requireModules('goals')],
    goalDetails.createGoal
  )
  router.get(
    '/goals/:id',
    [requireInternalKey, requireModules('goals')],
    controller.retrieveGoal
  )
  router.patch(
    '/goals/:id',
    [requireInternalKey, requireModules('goals')],
    goalDetails.updateGoal
  )
  router.delete(
    '/goals/:id',
    [requireInternalKey, requireModules('goals')],
    controller.removeGoal
  )
  router.patch(
    '/goals/:id/client-visibility',
    [requireInternalKey, requireModules('goals')],
    controller.setGoalVisibility
  )
  router.get(
    '/goals/:id/summary',
    [requireInternalKey, requireModules('goals')],
    goalDetails.retrieveSummary
  )
  router.get(
    '/goals/:id/workspace',
    [requireInternalKey, requireModules('goals')],
    goalDetails.retrieveWorkspace
  )
  router.get(
    '/goals/:id/planning',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.retrievePlanning
  )
  router.post(
    '/goals/:id/sections',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.createSection
  )
  router.patch(
    '/goals/:id/sections/:sectionId',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.updateSection
  )
  router.delete(
    '/goals/:id/sections/:sectionId',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.deleteSection
  )
  router.post(
    '/goals/:id/exit-criteria',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.createCriterion
  )
  router.patch(
    '/goals/:id/exit-criteria/:criterionId',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.updateCriterion
  )
  router.delete(
    '/goals/:id/exit-criteria/:criterionId',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.deleteCriterion
  )
  router.post(
    '/goals/:id/dependencies',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.createDependency
  )
  router.delete(
    '/goals/:id/dependencies/:dependencyId',
    [requireInternalKey, requireModules('goals')],
    goalPlanning.deleteDependency
  )
  router.get(
    '/goals/:id/comments',
    [requireInternalKey, requireModules('goals')],
    goalDetails.listComments
  )
  router.post(
    '/goals/:id/comments',
    [requireInternalKey, requireModules('goals')],
    goalDetails.createComment
  )
  router.patch(
    '/goals/:id/comments/:commentId',
    [requireInternalKey, requireModules('goals')],
    goalDetails.updateComment
  )
  router.delete(
    '/goals/:id/comments/:commentId',
    [requireInternalKey, requireModules('goals')],
    goalDetails.removeComment
  )
  router.patch(
    '/goals/:id/comments/:commentId/client-visibility',
    [requireInternalKey, requireModules('goals')],
    goalDetails.setCommentVisibility
  )
  router.get(
    '/goals/:id/events',
    [requireInternalKey, requireModules('goals')],
    goalDetails.listEvents
  )
  router.get(
    '/goals/:id/custom-field-values',
    [requireInternalKey, requireModules('goals')],
    goalDetails.listCustomFieldValues
  )
  router.put(
    '/goals/:id/custom-field-values',
    [requireInternalKey, requireModules('goals')],
    goalDetails.setCustomFieldValues
  )
  router.post(
    '/goals/:id/clone',
    [requireInternalKey, requireModules('goals')],
    goalDetails.cloneGoal
  )

  router.get(
    '/goal-custom-fields',
    [requireInternalKey, requireModules('goals')],
    goalDetails.listCustomFields
  )
  router.post(
    '/goal-custom-fields',
    [requireInternalKey, requireModules('goals')],
    goalDetails.createCustomField
  )
  router.patch(
    '/goal-custom-fields/:fieldId',
    [requireInternalKey, requireModules('goals')],
    goalDetails.updateCustomField
  )
  router.delete(
    '/goal-custom-fields/:fieldId',
    [requireInternalKey, requireModules('goals')],
    goalDetails.removeCustomField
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
