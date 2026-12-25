import { requireModules } from '../../http/module-access.js'
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  attachOrganizationProjectScope,
  canReadSharedScope,
  effectiveTeamPrincipal,
  isEffectiveAdmin,
  isPlainService,
  requireProjectAccessByMethod,
  requireProjectAccessVia,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import { canEditTeamIssue, canReadTeamIssue } from '../teams/index.js'
import { routeResourceList, viewOr } from '../list-views/resource-list.js'
import * as tenants from '../tenants/index.js'
import { cycleList } from './cycle-view.js'
import * as cycles from './cycles.controller.js'
import * as cyclesRepository from './cycles.repository.js'
import * as goalDetails from './goal-details.controller.js'
import * as goalPlanning from './goal-planning.controller.js'
import { listOrganizationGoalsController } from './goal-list.controller.js'
import { goalList } from './goal-view.js'
import { taskListList } from './task-list-view.js'
import * as taskLists from './task-lists.controller.js'
import * as taskListsRepository from './task-lists.repository.js'
import { triageList } from './triage-list.js'
import * as controller from './work-structure.controller.js'
import * as workStructureRepository from './work-structure.repository.js'

async function projectIdForGoal(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const id = String(req.params.id ?? '')
  const goal = id.startsWith('ms_')
    ? await workStructureRepository.retrieveGoal(tenant.id, id)
    : await workStructureRepository.retrieveGoalByKey(
        tenant.id,
        null,
        id.trim()
      )
  return goal?.projectId ?? null
}

async function projectIdForTaskList(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const list = await taskListsRepository.retrieveTaskList(
    tenant.id,
    String(req.params.id ?? '')
  )
  return list?.projectId ?? null
}

const guardOptionalBodyProjectWrite: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const projectId =
      req.body &&
      typeof req.body === 'object' &&
      typeof req.body.projectId === 'string'
        ? req.body.projectId.trim()
        : ''
    if (!projectId) return next()
    const organizationId = String(req.params.organizationId ?? '')
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      organizationId,
      projectId,
      actor,
      'write'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
    next()
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    next(error)
  }
}

const guardCycle: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const organizationId = String(req.params.organizationId ?? '')
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return next()
    const actor = await resolveProjectActor(req, res, tenant.id)
    if (isPlainService(actor)) {
      if (actor.operatorRead && req.method !== 'GET' && req.method !== 'HEAD') {
        return sendProjectsError(res, 'projects/forbidden')
      }
      return next()
    }
    const cycle = await cyclesRepository.retrieveCycle(
      tenant.id,
      String(req.params.id ?? '')
    )
    if (!cycle) return sendProjectsError(res, 'projects/cycle-not-found')
    const access =
      req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'
    if (cycle.projectId) {
      const checked = await resolveProjectScope(
        organizationId,
        cycle.projectId,
        actor,
        access,
        { notFoundCode: 'projects/cycle-not-found' }
      )
      if (checked.error)
        return sendProjectsResult(res, { data: null, error: checked.error })
      return next()
    }
    // Team-only / workspace cycle (`projectId = null`): hidden from guests, denied users, and project-scoped workers.
    if (!canReadSharedScope(actor)) {
      return sendProjectsError(res, 'projects/cycle-not-found')
    }
    const principal = effectiveTeamPrincipal(actor)
    if (cycle.teamId && !isEffectiveAdmin(actor)) {
      // A team-only cycle needs a Team principal that can see the team.
      const ok =
        principal !== null &&
        (access === 'read'
          ? await canReadTeamIssue(principal, cycle.teamId)
          : await canEditTeamIssue(principal, cycle.teamId))
      if (!ok) return sendProjectsError(res, 'projects/cycle-not-found')
    }
    next()
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    next(error)
  }
}

export function createWorkStructureRouter(): Router {
  const router = Router({ mergeParams: true })
  const guardGoal = requireProjectAccessVia(projectIdForGoal, undefined, {
    notFoundCode: 'projects/goal-not-found',
  })
  const guardTaskList = requireProjectAccessVia(
    projectIdForTaskList,
    undefined,
    { notFoundCode: 'projects/task-list-not-found' }
  )
  const orgScope = attachOrganizationProjectScope()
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
  router.post(
    '/workflow-states/reorder',
    requireInternalKey,
    controller.reorderWorkflowStates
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
    [requireInternalKey, requireModules('goals'), orgScope],
    controller.listGoals
  )
  router.get(
    '/goals/all/counts',
    [requireInternalKey, requireModules('goals'), orgScope],
    goalList.counts
  )
  router.get(
    '/goals/all/view-fields',
    [requireInternalKey, requireModules('goals'), orgScope],
    goalList.viewFields
  )
  router.get(
    '/goals/all/neighbours',
    [requireInternalKey, requireModules('goals'), orgScope],
    goalList.neighbours
  )
  router.get(
    '/goals/all',
    [requireInternalKey, requireModules('goals'), orgScope],
    viewOr(goalList.list, listOrganizationGoalsController)
  )
  router.post(
    '/goals',
    [
      requireInternalKey,
      requireModules('goals'),
      guardOptionalBodyProjectWrite,
    ],
    goalDetails.createGoal
  )
  router.get(
    '/goals/:id',
    [requireInternalKey, requireModules('goals'), guardGoal],
    controller.retrieveGoal
  )
  router.patch(
    '/goals/:id',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.updateGoal
  )
  router.delete(
    '/goals/:id',
    [requireInternalKey, requireModules('goals'), guardGoal],
    controller.removeGoal
  )
  router.patch(
    '/goals/:id/client-visibility',
    [requireInternalKey, requireModules('goals'), guardGoal],
    controller.setGoalVisibility
  )
  router.get(
    '/goals/:id/summary',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.retrieveSummary
  )
  router.get(
    '/goals/:id/workspace',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.retrieveWorkspace
  )
  router.get(
    '/goals/:id/planning',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.retrievePlanning
  )
  router.post(
    '/goals/:id/sections',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.createSection
  )
  router.patch(
    '/goals/:id/sections/:sectionId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.updateSection
  )
  router.delete(
    '/goals/:id/sections/:sectionId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.deleteSection
  )
  router.post(
    '/goals/:id/exit-criteria',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.createCriterion
  )
  router.patch(
    '/goals/:id/exit-criteria/:criterionId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.updateCriterion
  )
  router.delete(
    '/goals/:id/exit-criteria/:criterionId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.deleteCriterion
  )
  router.post(
    '/goals/:id/dependencies',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.createDependency
  )
  router.delete(
    '/goals/:id/dependencies/:dependencyId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalPlanning.deleteDependency
  )
  router.get(
    '/goals/:id/comments',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.listComments
  )
  router.post(
    '/goals/:id/comments',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.createComment
  )
  router.patch(
    '/goals/:id/comments/:commentId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.updateComment
  )
  router.delete(
    '/goals/:id/comments/:commentId',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.removeComment
  )
  router.patch(
    '/goals/:id/comments/:commentId/client-visibility',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.setCommentVisibility
  )
  router.get(
    '/goals/:id/events',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.listEvents
  )
  router.get(
    '/goals/:id/custom-field-values',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.listCustomFieldValues
  )
  router.put(
    '/goals/:id/custom-field-values',
    [requireInternalKey, requireModules('goals'), guardGoal],
    goalDetails.setCustomFieldValues
  )
  router.post(
    '/goals/:id/clone',
    [requireInternalKey, requireModules('goals'), guardGoal],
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
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessByMethod,
    ],
    taskLists.listTaskLists
  )
  router.post(
    '/projects/:projectId/task-lists',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessByMethod,
    ],
    taskLists.createTaskList
  )
  router.put(
    '/projects/:projectId/task-lists/order',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessByMethod,
    ],
    taskLists.reorderTaskLists
  )
  router.get(
    '/projects/:projectId/work-breakdown',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessByMethod,
    ],
    taskLists.workBreakdown
  )
  for (const [path, handler] of [
    ['/task-lists', taskListList.list],
    ['/task-lists/counts', taskListList.counts],
    ['/task-lists/view-fields', taskListList.viewFields],
  ] as const)
    router.get(
      path,
      [requireInternalKey, requireModules('projects'), orgScope],
      handler
    )
  router.get(
    '/task-lists/:id',
    [requireInternalKey, requireModules('projects'), guardTaskList],
    taskLists.retrieveTaskList
  )
  router.patch(
    '/task-lists/:id',
    [requireInternalKey, requireModules('projects'), guardTaskList],
    taskLists.updateTaskList
  )
  router.delete(
    '/task-lists/:id',
    [requireInternalKey, requireModules('projects'), guardTaskList],
    taskLists.removeTaskList
  )
  router.post(
    '/task-lists/:id/archive',
    [requireInternalKey, requireModules('projects'), guardTaskList],
    taskLists.archiveTaskList
  )
  router.post(
    '/task-lists/:id/restore',
    [requireInternalKey, requireModules('projects'), guardTaskList],
    taskLists.restoreTaskList
  )
  router.post(
    '/task-lists/:id/issues',
    [requireInternalKey, requireModules('projects'), guardTaskList],
    taskLists.moveIssues
  )

  routeResourceList(
    router,
    '/triage',
    [
      // The guard of the Teams, whose inboxes this list joins.
      requireInternalKeyOrSession({
        module: 'projects',
        permission: 'projects.view',
      }),
      orgScope,
    ],
    triageList
  )

  router.get(
    '/cycles',
    [requireInternalKey, requireModules('cycles'), orgScope],
    viewOr(cycleList.list, cycles.listCycles)
  )
  router.get(
    '/cycles/counts',
    [requireInternalKey, requireModules('cycles'), orgScope],
    cycleList.counts
  )
  router.get(
    '/cycles/view-fields',
    [requireInternalKey, requireModules('cycles'), orgScope],
    cycleList.viewFields
  )
  router.post(
    '/cycles',
    [
      requireInternalKey,
      requireModules('cycles'),
      guardOptionalBodyProjectWrite,
    ],
    cycles.createCycle
  )
  router.get(
    '/cycles/:id',
    [requireInternalKey, requireModules('cycles'), guardCycle],
    cycles.retrieveCycle
  )
  router.patch(
    '/cycles/:id',
    [requireInternalKey, requireModules('cycles'), guardCycle],
    cycles.updateCycle
  )
  router.delete(
    '/cycles/:id',
    [requireInternalKey, requireModules('cycles'), guardCycle],
    cycles.removeCycle
  )
  router.post(
    '/cycles/:id/issues',
    [requireInternalKey, requireModules('cycles'), guardCycle],
    cycles.assignIssues
  )
  router.delete(
    '/cycles/:id/issues/:issueId',
    [requireInternalKey, requireModules('cycles'), guardCycle],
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
