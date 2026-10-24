import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './teams.controller.js'
import {
  resolveCoreTeamEntitlements,
  type TeamEntitlementResolver,
} from './team-entitlements.js'

export function createTeamsRouter(
  resolveEntitlements: TeamEntitlementResolver = resolveCoreTeamEntitlements
): Router {
  const router = Router({ mergeParams: true })
  router.use(
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    })
  )
  router.use(controller.resolveTeamContext)
  router.get('/', controller.list)
  router.post('/', controller.create(resolveEntitlements))
  router.get('/ownerless', controller.ownerless)
  router.get('/:teamId', controller.retrieve)
  router.patch('/:teamId', controller.update)
  router.post('/:teamId/retire', controller.retire(true))
  router.post('/:teamId/restore', controller.retire(false))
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
  return router
}
