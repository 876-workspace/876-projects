import { Router } from 'express'
import * as contracts from '@876/projects/host-contracts/workspace'
import * as service from './workspace.service.js'
import { hostRoute } from './host-route.js'

export function createWorkspaceHostRouter() {
  const router = Router()
  hostRoute(
    router,
    '/workspace/members/list',
    contracts.membersListArgsSchema,
    service.membersList
  )
  hostRoute(
    router,
    '/workspace/members/retrieve-me',
    contracts.membersRetrieveMeArgsSchema,
    service.membersRetrieveMe
  )
  hostRoute(
    router,
    '/workspace/app-memberships/list-for-member',
    contracts.appMembershipsListForMemberArgsSchema,
    service.appMembershipsListForMember
  )
  hostRoute(
    router,
    '/workspace/app-memberships/create',
    contracts.appMembershipsCreateArgsSchema,
    service.appMembershipsCreate
  )
  hostRoute(
    router,
    '/workspace/app-memberships/update',
    contracts.appMembershipsUpdateArgsSchema,
    service.appMembershipsUpdate
  )
  hostRoute(
    router,
    '/workspace/app-memberships/delete',
    contracts.appMembershipsDeleteArgsSchema,
    service.appMembershipsDelete
  )
  hostRoute(
    router,
    '/workspace/org-app-roles/list',
    contracts.orgAppRolesListArgsSchema,
    service.orgAppRolesList
  )
  hostRoute(
    router,
    '/workspace/employees/list',
    contracts.employeesListArgsSchema,
    service.employeesList
  )
  hostRoute(
    router,
    '/workspace/groups/list',
    contracts.groupsListArgsSchema,
    service.groupsList
  )
  return router
}
