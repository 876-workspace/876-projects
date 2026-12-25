import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { routeResourceList, viewOr } from '../list-views/resource-list.js'
import { teamList } from './team-view.js'
import { userList } from './user-list.js'
import * as controller from './teams.controller.js'
import * as retention from '../issues/issue-retention.controller.js'
import * as autoClose from '../issues/issue-auto-close.controller.js'
import * as workflow from '../work-structure/team-workflow.controller.js'
import * as triage from '../work-structure/team-triage.controller.js'
import * as teamCycles from '../work-structure/team-cycles.controller.js'
import * as cycleSettings from '../work-structure/team-cycle-settings.controller.js'
import { resolveTeamEntitlements } from './team-entitlements.js'
import type { TeamEntitlementResolver } from '@876/projects/providers'

export function createTeamsRouter(
  resolveEntitlements: TeamEntitlementResolver = resolveTeamEntitlements
): Router {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    })
  )
  router.get(
    '/people',
    controller.resolvePeopleContext,
    controller.peopleProjection
  )
  router.use(controller.resolveTeamContext)
  router.get('/manageable', controller.listManageable)
  router.get('/', viewOr(teamList.list, controller.list))
  router.get('/counts', teamList.counts)
  router.get('/view-fields', teamList.viewFields)
  router.post('/', controller.create(resolveEntitlements))
  router.get('/ownerless', controller.ownerless)
  router.get('/:teamId', controller.retrieve)
  router.patch('/:teamId', controller.update(resolveEntitlements))
  router.post(
    '/:teamId/parent-preview',
    controller.previewParentChange(resolveEntitlements)
  )
  router.put('/:teamId/parent', controller.changeParent(resolveEntitlements))
  router.post('/:teamId/retire', controller.retire(true))
  router.post('/:teamId/restore', controller.retire(false))
  const edit = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.edit',
  })
  const autoCloseAccess = requireInternalKeyOrSession({ module: 'issues', permission: 'projects.edit' })
  router.get('/:teamId/issue-auto-close', autoCloseAccess, autoClose.get)
  router.post('/:teamId/issue-auto-close/preview', autoCloseAccess, autoClose.preview)
  router.put('/:teamId/issue-auto-close', autoCloseAccess, autoClose.put)
  router.get('/:teamId/workflow-states', workflow.list)
  const retentionEdit = requireInternalKeyOrSession({ module: 'issues', permission: 'projects.edit' })
  router.get('/:teamId/issue-retention', retentionEdit, retention.get)
  router.post('/:teamId/issue-retention/preview', retentionEdit, retention.preview)
  router.put('/:teamId/issue-retention', retentionEdit, retention.put)
  router.get('/:teamId/cycle-settings', cycleSettings.get)
  router.put('/:teamId/cycle-settings', edit, cycleSettings.put)
  router.get('/:teamId/cycles/current', teamCycles.current)
  router.get('/:teamId/cycles', teamCycles.list)
  router.get('/:teamId/triage', triage.list)
  router.get('/:teamId/triage/count', triage.count)
  router.post('/:teamId/triage/:issueRef/accept', edit, triage.accept)
  router.post('/:teamId/triage/:issueRef/decline', edit, triage.decline)
  router.post('/:teamId/triage/:issueRef/duplicate', edit, triage.duplicate)
  router.post('/:teamId/triage/:issueRef/snooze', edit, triage.snooze)
  router.post('/:teamId/workflow-states/customize', edit, workflow.customize)
  router.post('/:teamId/workflow-states/reorder', edit, workflow.reorder)
  router.post('/:teamId/workflow-states', edit, workflow.create)
  router.patch('/:teamId/workflow-states/:stateId', edit, workflow.update)
  router.post(
    '/:teamId/workflow-states/:stateId/archive',
    edit,
    workflow.archive
  )
  router.get('/:teamId/members', controller.listMembers)
  router.post('/:teamId/members', controller.addMember)
  router.patch('/:teamId/members/:membershipId', controller.updateMemberRole)
  router.delete(
    '/:teamId/members/:membershipId',
    controller.removeMember(false)
  )
  router.post('/:teamId/join', controller.join)
  router.post('/:teamId/leave', controller.removeMember(true))
  router.post('/:teamId/claim-ownership', controller.claim)
  router.get('/:teamId/group-bindings', controller.listGroupBindings)
  router.post(
    '/:teamId/group-bindings',
    controller.createGroupBinding(resolveEntitlements)
  )
  router.post(
    '/:teamId/group-bindings/:bindingId/sync',
    controller.syncGroupBinding
  )
  router.get(
    '/:teamId/group-bindings/:bindingId/unbind-preview',
    controller.previewGroupUnbind
  )
  router.delete('/:teamId/group-bindings/:bindingId', controller.unbindGroup)
  return router
}

/**
 * The members and open invitations of an organization, on views. Mounted at
 * `/workspace-users`; only a verified person can read it.
 */
export function createWorkspaceUsersRouter(): Router {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.resolvePeopleContext
  )
  routeResourceList(router, '/', [], userList)
  return router
}
